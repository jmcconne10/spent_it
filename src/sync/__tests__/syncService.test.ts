import { describe, expect, it } from "vitest";
import {
  MonarchSessionExpiredError,
  type MonarchCategory,
  type MonarchClient,
  type MonarchSplitInput,
  type MonarchSplitTransaction,
  type MonarchTag,
  type MonarchTransaction,
  type UpdateTransactionParams,
} from "../../monarch/types.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParseResult,
} from "../../parser/types.ts";
import { createNodeSqliteExecutor } from "../../storage/nodeSqliteExecutor.ts";
import { createNoteRepository } from "../../storage/noteRepository.ts";
import { createSyncService } from "../syncService.ts";

const CATEGORIES: MonarchCategory[] = [
  { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  { id: "cat-sporting", name: "Sporting Goods", groupName: "Shopping" },
  { id: "cat-clothing", name: "Clothing", groupName: "Shopping" },
];

interface FakeMonarchHarness {
  client: MonarchClient;
  transactions: Map<string, MonarchTransaction>;
  tags: MonarchTag[];
  updateCalls: Array<{ id: string; updates: UpdateTransactionParams }>;
  splitCalls: Array<{
    transactionId: string;
    splits: ReadonlyArray<MonarchSplitInput>;
  }>;
  failNextWith?: Error;
}

function createFakeMonarch(
  initialTransactions: MonarchTransaction[],
  initialTags: MonarchTag[] = []
): FakeMonarchHarness {
  const transactions = new Map(initialTransactions.map((t) => [t.id, { ...t }]));
  const splitParentIds = new Set<string>();
  const splitChildrenByParent = new Map<string, string[]>();
  const tags = [...initialTags];
  const updateCalls: Array<{ id: string; updates: UpdateTransactionParams }> = [];
  const splitCalls: Array<{
    transactionId: string;
    splits: ReadonlyArray<MonarchSplitInput>;
  }> = [];
  let splitSeq = 0;

  const harness: FakeMonarchHarness = {
    transactions,
    tags,
    updateCalls,
    splitCalls,
    client: {
      async login() {
        return { status: "authenticated", token: "tok" };
      },
      async getMe() {
        if (harness.failNextWith) {
          const err = harness.failNextWith;
          harness.failNextWith = undefined;
          throw err;
        }
        return { id: "u-1", firstName: "Robin", email: "robin@example.com" };
      },
      async getAccounts() {
        return [];
      },
      async getCategories() {
        return CATEGORIES;
      },
      async getTags() {
        return [...tags];
      },
      async createTag(name: string, color = "#4A90D9") {
        const tag: MonarchTag = { id: `tag-${tags.length + 1}`, name, color };
        tags.push(tag);
        return tag;
      },
      async getTransactions() {
        return Array.from(transactions.values())
          .filter((t) => !splitParentIds.has(t.id))
          .map((t) => ({
            ...t,
            tags: [...t.tags],
          }));
      },
      async getTransaction(id: string) {
        const t = transactions.get(id);
        if (!t) return null;
        return {
          ...t,
          tags: [...t.tags],
          ...(splitParentIds.has(id) ? { hasSplitTransactions: true } : {}),
        };
      },
      async updateTransaction(id: string, updates: UpdateTransactionParams) {
        updateCalls.push({ id, updates });
        const existing = transactions.get(id);
        if (!existing) {
          throw new Error(`Missing txn ${id}`);
        }
        const next: MonarchTransaction = {
          ...existing,
          ...(updates.categoryId !== undefined
            ? { categoryId: updates.categoryId }
            : {}),
          ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
          ...(updates.needsReview !== undefined
            ? { needsReview: updates.needsReview }
            : {}),
          ...(updates.tagIds !== undefined
            ? {
                tags: updates.tagIds.map((tagId) => {
                  const found = tags.find((t) => t.id === tagId);
                  return found ?? { id: tagId, name: tagId, color: null };
                }),
              }
            : {}),
        };
        transactions.set(id, next);
        return next;
      },
      async splitTransaction(
        transactionId: string,
        splits: ReadonlyArray<MonarchSplitInput>
      ): Promise<MonarchSplitTransaction[]> {
        splitCalls.push({ transactionId, splits: [...splits] });
        const parent = transactions.get(transactionId);
        if (!parent) {
          throw new Error(`Missing parent txn ${transactionId}`);
        }
        const prevChildIds = splitChildrenByParent.get(transactionId) ?? [];
        for (const cid of prevChildIds) {
          transactions.delete(cid);
        }
        if (splits.length === 0) {
          splitParentIds.delete(transactionId);
          splitChildrenByParent.delete(transactionId);
          return [];
        }

        const sumCents = splits.reduce(
          (sum, s) => sum + Math.round(s.amount * 100),
          0
        );
        if (sumCents !== Math.round(parent.amount * 100)) {
          throw new Error(
            `Split sum ${sumCents} does not match parent ${Math.round(parent.amount * 100)}`
          );
        }

        splitParentIds.add(transactionId);
        const childIds: string[] = [];
        const created: MonarchSplitTransaction[] = splits.map((s) => {
          splitSeq += 1;
          const id = `${transactionId}:split:${splitSeq}`;
          childIds.push(id);
          const catName =
            CATEGORIES.find((c) => c.id === s.categoryId)?.name ?? null;
          transactions.set(id, {
            id,
            date: parent.date,
            amount: s.amount,
            pending: parent.pending,
            accountId: parent.accountId,
            accountName: parent.accountName,
            merchantName: s.merchantName,
            categoryId: s.categoryId,
            categoryName: catName,
            notes: "",
            tags: [],
            needsReview: false,
            isSplitTransaction: true,
          });
          return {
            id,
            merchantName: s.merchantName,
            categoryId: s.categoryId,
            categoryName: catName,
            amount: s.amount,
            notes: "",
          };
        });
        splitChildrenByParent.set(transactionId, childIds);
        return created;
      },
    },
  };

  return harness;
}

function createFakeParser(
  handler: (rawText: string) => Promise<ParseResult>
): NoteParser {
  return {
    parse: async (input) => handler(input.rawText),
  };
}

async function setupHarness(
  initialTransactions: MonarchTransaction[],
  parserHandler: (rawText: string) => Promise<ParseResult>,
  initialTags: MonarchTag[] = [],
  getExcludedAccountIds?: () => Promise<string[]>
) {
  const repo = createNoteRepository(createNodeSqliteExecutor(":memory:"));
  await repo.init();
  const monarch = createFakeMonarch(initialTransactions, initialTags);
  const parser = createFakeParser(parserHandler);
  const sync = createSyncService({
    repo,
    monarch: monarch.client,
    parser,
    getBaseCategoryGuide: async () => "## Sporting Goods\nKids sports gear",
    getExcludedAccountIds,
  });
  return { repo, monarch, sync };
}

function stubRedirect(
  monarch: FakeMonarchHarness,
  oldId: string,
  newId: string
): void {
  const origGetTransaction = monarch.client.getTransaction;
  monarch.client.getTransaction = async (id: string) =>
    id === oldId ? origGetTransaction(newId) : origGetTransaction(id);
}

describe("SyncService", () => {
  it("parses raw note, auto-creates per-person tag, appends note, sets category, and leaves needsReview untouched on confident match", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-walmart",
          date: "2026-12-06",
          amount: -52.47,
          pending: false,
          merchantName: "WM SUPERCENTER #1234",
          categoryId: "cat-groceries",
          notes: "Bank memo",
          tags: [],
          needsReview: true, // pre-existing Monarch review state should stay untouched on confident match
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Walmart",
          approximateAmount: 50,
          purchasedAt: "2026-12-05",
          parts: [
            {
              categoryId: "cat-sporting",
              amount: 50,
              description: "sporting equipment for the kids",
            },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Sporting equipment for the kids",
        },
      })
    );

    const note = await repo.createRawNote({
      id: "note-1",
      rawText: "Walmart about $50 on sporting equipment for the kids",
      capturedAt: "2026-12-05T18:30:00Z",
    });

    const result = await sync.runSync({ now: "2026-12-06T12:00:00Z" });
    expect(result.ok).toBe(true);
    expect(result.matchedCount).toBe(1);

    // Auto-created Robin's note tag
    expect(monarch.tags.map((t) => t.name)).toContain("Robin's note");

    // Monarch transaction updated: appended note, category set, tag applied, needsReview untouched
    const updatedTxn = monarch.transactions.get("txn-walmart")!;
    expect(updatedTxn.categoryId).toBe("cat-sporting");
    expect(updatedTxn.notes).toBe("Bank memo\nSporting equipment for the kids");
    expect(updatedTxn.tags.map((t) => t.name)).toEqual(["Robin's note"]);
    expect(updatedTxn.needsReview).toBe(true);
    expect(monarch.updateCalls[0]?.updates.needsReview).toBeUndefined();

    // Local note stores permanent link + pre-claim snapshot
    const saved = await repo.getById(note.id);
    expect(saved?.status).toBe("matched");
    expect(saved?.claim).toMatchObject({
      monarchTransactionId: "txn-walmart",
      originalCategoryId: "cat-groceries",
      originalNote: "Bank memo",
      originalNeedsReview: true,
      originalTagIds: [],
      appliedNote: "Sporting equipment for the kids",
    });
  });

  it("supports dry-run mode without creating tags, mutating Monarch, or changing note match status", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-1",
          date: "2026-12-06",
          amount: -50,
          pending: false,
          merchantName: "WM SUPERCENTER",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Walmart",
          approximateAmount: 50,
          purchasedAt: "2026-12-05",
          parts: [
            { categoryId: "cat-sporting", amount: 50, description: "cleats" },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Cleats",
        },
      })
    );

    const note = await repo.createRawNote({
      id: "note-dry",
      rawText: "Walmart $50 cleats",
      capturedAt: "2026-12-05T18:30:00Z",
    });

    const result = await sync.runSync({
      now: "2026-12-06T12:00:00Z",
      dryRun: true,
    });

    expect(result.ok).toBe(true);
    expect(result.plannedWrites).toHaveLength(1);
    expect(result.plannedWrites[0]?.transactionId).toBe("txn-1");
    expect(monarch.updateCalls).toHaveLength(0);
    expect(monarch.tags).toHaveLength(0);
    expect((await repo.getById(note.id))?.status).toBe("parsed_pending_match");
  });

  it("sets needsReview=true on ties, then clears needsReview on confirmTie, or reverts old txn on linkTransaction switch", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-a",
          date: "2026-12-06",
          amount: -49.5,
          pending: false,
          merchantName: "AMZN MKTP US*1A2B",
          categoryId: "cat-groceries",
          notes: "Original A",
          tags: [],
          needsReview: false,
        },
        {
          id: "txn-b",
          date: "2026-12-06",
          amount: -50.8,
          pending: false,
          merchantName: "AMAZON.COM*9Z8Y",
          categoryId: "cat-groceries",
          notes: "Original B",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Amazon",
          approximateAmount: 50,
          purchasedAt: "2026-12-05",
          parts: [
            { categoryId: "cat-sporting", amount: 50, description: "basketball" },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Basketball",
        },
      }),
      [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }]
    );

    const note = await repo.createRawNote({
      id: "note-tie",
      rawText: "Amazon $50 basketball",
      capturedAt: "2026-12-05T18:00:00Z",
    });

    await sync.runSync({ now: "2026-12-06T12:00:00Z" });
    const tiedNote = await repo.getById(note.id);
    expect(tiedNote?.status).toBe("matched_tie");
    expect(monarch.transactions.get("txn-a")?.needsReview).toBe(true);

    // Switch from txn-a to txn-b -> reverts txn-a cleanly and claims txn-b cleanly
    await sync.linkTransaction(note.id, "txn-b", "2026-12-06T13:00:00Z");

    const txnA = monarch.transactions.get("txn-a")!;
    expect(txnA.categoryId).toBe("cat-groceries");
    expect(txnA.notes).toBe("Original A");
    expect(txnA.needsReview).toBe(false);
    expect(txnA.tags).toEqual([]);

    const txnB = monarch.transactions.get("txn-b")!;
    expect(txnB.categoryId).toBe("cat-sporting");
    expect(txnB.notes).toBe("Original B\nBasketball");
    expect(txnB.needsReview).toBe(false);
    expect(txnB.tags.map((t) => t.name)).toEqual(["Robin's note"]);
    expect((await repo.getById(note.id))?.status).toBe("matched");
  });

  it("re-fetches before claiming and skips if partner phone already tagged the transaction", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-race",
          date: "2026-12-06",
          amount: -50,
          pending: false,
          merchantName: "WM SUPERCENTER",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Walmart",
          approximateAmount: 50,
          purchasedAt: "2026-12-05",
          parts: [
            { categoryId: "cat-sporting", amount: 50, description: "cleats" },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Cleats",
        },
      }),
      [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }]
    );

    // Simulate Joe's phone claiming txn-race right between getTransactions and getTransaction re-fetch
    const origGetTxn = monarch.client.getTransaction.bind(monarch.client);
    monarch.client.getTransaction = async (id: string) => {
      const txn = await origGetTxn(id);
      if (txn && id === "txn-race") {
        return {
          ...txn,
          tags: [{ id: "tag-joe", name: "Joe's note", color: "#50B83C" }],
        };
      }
      return txn;
    };

    const note = await repo.createRawNote({
      id: "note-race",
      rawText: "Walmart $50 cleats",
      capturedAt: "2026-12-05T18:00:00Z",
    });

    await sync.runSync({ now: "2026-12-06T12:00:00Z" });
    expect(monarch.updateCalls).toHaveLength(0);
    expect((await repo.getById(note.id))?.status).toBe("parsed_pending_match");
  });

  it("handles transient parser errors without marking red, marks semantic parse failures needs_review, and marks expired unmatched notes never_matched", async () => {
    let callCount = 0;
    const { repo, sync } = await setupHarness([], async (rawText) => {
      callCount++;
      if (rawText === "offline note") {
        throw new ParserTransientError("Offline");
      }
      if (rawText === "gibberish") {
        return {
          status: "needs_review",
          reason: "Could not identify a store name.",
          engine: "gemini",
        };
      }
      return {
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Target",
          approximateAmount: 25,
          purchasedAt: "2026-12-01",
          parts: [
            { categoryId: "cat-groceries", amount: 25, description: "snacks" },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Snacks",
        },
      };
    });

    await repo.createRawNote({
      id: "n-offline",
      rawText: "offline note",
      capturedAt: "2026-12-12T10:00:00Z",
    });
    await repo.createRawNote({
      id: "n-bad",
      rawText: "gibberish",
      capturedAt: "2026-12-12T10:00:00Z",
    });
    await repo.createRawNote({
      id: "n-old",
      rawText: "Target $25 snacks",
      capturedAt: "2026-12-01T10:00:00Z",
    });

    await sync.runSync({ now: "2026-12-12T12:00:00Z" });

    expect(callCount).toBe(3);
    expect((await repo.getById("n-offline"))?.status).toBe("raw_pending_parse");
    expect((await repo.getById("n-bad"))?.status).toBe("needs_review");
    expect((await repo.getById("n-old"))?.status).toBe("never_matched");
  });

  it("syncs repeated edits on a matched note without duplicating pre-existing note text, and reverts Monarch on deleteNote", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-edit",
          date: "2026-12-06",
          amount: -50,
          pending: false,
          merchantName: "WM SUPERCENTER",
          categoryId: "cat-groceries",
          notes: "Bank memo",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Walmart",
          approximateAmount: 50,
          purchasedAt: "2026-12-05",
          parts: [
            { categoryId: "cat-sporting", amount: 50, description: "cleats" },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Cleats",
        },
      }),
      [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }]
    );

    const note = await repo.createRawNote({
      id: "note-edit",
      rawText: "Walmart $50 cleats",
      capturedAt: "2026-12-05T18:00:00Z",
    });

    await sync.runSync({ now: "2026-12-06T12:00:00Z" });

    await sync.editNote(
      note.id,
      { primaryCategoryId: "cat-groceries", conciseNote: "Soccer cleats + socks" },
      "2026-12-06T13:00:00Z"
    );
    await sync.editNote(
      note.id,
      { conciseNote: "Kids soccer cleats and shin guards" },
      "2026-12-06T13:05:00Z"
    );

    expect(monarch.transactions.get("txn-edit")?.notes).toBe(
      "Bank memo\nKids soccer cleats and shin guards"
    );
    expect(monarch.transactions.get("txn-edit")?.categoryId).toBe("cat-groceries");

    // Delete reverts Monarch cleanly
    await sync.deleteNote(note.id);
    expect(await repo.getById(note.id)).toBeNull();
    const reverted = monarch.transactions.get("txn-edit")!;
    expect(reverted.categoryId).toBe("cat-groceries");
    expect(reverted.notes).toBe("Bank memo");
    expect(reverted.tags).toEqual([]);
  });

  it("records Monarch session expiry in sync metadata for the red banner while preserving lastSyncSucceededAt", async () => {
    const { repo, monarch, sync } = await setupHarness([], async () => ({
      status: "needs_review",
      reason: "unused",
      engine: "apple",
    }));

    await sync.runSync({ now: "2026-12-05T18:00:00Z" });
    expect(await repo.getSyncMetadata()).toEqual({
      lastSyncSucceededAt: "2026-12-05T18:00:00Z",
      lastSyncError: null,
    });

    monarch.failNextWith = new MonarchSessionExpiredError();
    const failed = await sync.runSync({ now: "2026-12-06T09:00:00Z" });

    expect(failed.ok).toBe(false);
    expect(failed.isAuthError).toBe(true);
    expect(await repo.getSyncMetadata()).toEqual({
      lastSyncSucceededAt: "2026-12-05T18:00:00Z",
      lastSyncError: "Monarch session expired. Please sign in again.",
    });
  });

  it("snapshots matched Monarch account/amount/date/category, tracks tieCandidateIds, unlinks and excludes wrong matches, and allows manual override", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-wrong",
          date: "2026-12-06",
          amount: -49.5,
          pending: true,
          accountName: "Chase Sapphire",
          merchantName: "AMZN MKTP US*1A2B",
          categoryId: "cat-groceries",
          categoryName: "Groceries",
          notes: "Old note A",
          tags: [],
          needsReview: false,
        },
        {
          id: "txn-right",
          date: "2026-12-06",
          amount: -50.25,
          pending: false,
          accountName: "Amex Gold",
          merchantName: "AMAZON.COM*9Z8Y",
          categoryId: "cat-groceries",
          categoryName: "Groceries",
          notes: "Old note B",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Amazon",
          approximateAmount: 50,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-sporting", amount: 50, description: "Baseball glove" },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "Baseball glove",
        },
      }),
      [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }]
    );

    const note = await repo.createRawNote({
      id: "note-tie-unlink",
      rawText: "Amazon $50 baseball glove",
      capturedAt: "2026-12-06T12:00:00Z",
    });

    await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    const tied = (await repo.getById(note.id))!;
    expect(tied.status).toBe("matched_tie");
    expect(tied.tieCandidateIds).toEqual(["txn-right", "txn-wrong"]);
    expect(tied.claim?.matchedAccountName).toBe("Amex Gold");
    expect(tied.claim?.matchedAmount).toBe(-50.25);
    expect(tied.claim?.matchedDate).toBe("2026-12-06");
    expect(tied.claim?.matchedCategoryName).toBe("Sporting Goods");
    expect(tied.claim?.matchedPending).toBe(false);

    // Unlink wrong match -> reverts txn-right, adds txn-right to excludedTransactionIds, returns to parsed_pending_match
    const unlinked = await sync.unlinkTransaction(note.id, "2026-12-06T12:10:00Z");
    expect(unlinked.status).toBe("parsed_pending_match");
    expect(unlinked.claim).toBeNull();
    expect(unlinked.tieCandidateIds).toEqual([]);
    expect(unlinked.excludedTransactionIds).toEqual(["txn-right"]);
    expect(monarch.transactions.get("txn-right")?.notes).toBe("Old note B");
    expect(monarch.transactions.get("txn-right")?.categoryId).toBe("cat-groceries");
    expect(monarch.transactions.get("txn-right")?.tags).toEqual([]);
    expect(monarch.transactions.get("txn-right")?.needsReview).toBe(false);

    // Next sync skips txn-right and confidently claims txn-wrong
    await sync.runSync({ now: "2026-12-06T12:15:00Z" });
    const reMatched = (await repo.getById(note.id))!;
    expect(reMatched.status).toBe("matched");
    expect(reMatched.claim?.monarchTransactionId).toBe("txn-wrong");
    expect(reMatched.claim?.matchedAccountName).toBe("Chase Sapphire");
    expect(reMatched.claim?.matchedPending).toBe(true);

    // Unlink txn-wrong too -> now both are excluded, so next sync stays parsed_pending_match
    await sync.unlinkTransaction(note.id, "2026-12-06T12:20:00Z");
    await sync.runSync({ now: "2026-12-06T12:25:00Z" });
    const waiting = (await repo.getById(note.id))!;
    expect(waiting.status).toBe("parsed_pending_match");
    expect(waiting.excludedTransactionIds).toEqual(["txn-right", "txn-wrong"]);

    // Manual override can explicitly link a previously excluded transaction and removes it from exclusions
    const manual = await sync.linkTransaction(
      note.id,
      "txn-right",
      "2026-12-06T12:30:00Z"
    );
    expect(manual.status).toBe("matched");
    expect(manual.claim?.monarchTransactionId).toBe("txn-right");
    expect(manual.excludedTransactionIds).toEqual(["txn-wrong"]);
  });

  it("refreshes live Monarch details via refreshMatchedNote and backfills legacy matched claims during runSync", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-legacy",
          date: "2026-12-05",
          amount: -58.4,
          pending: false,
          accountName: "Chase Sapphire",
          merchantName: "LA PLACITA GRILL",
          categoryId: "cat-groceries",
          categoryName: "Groceries",
          notes: "Dinner",
          tags: [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }],
          needsReview: false,
        },
      ],
      async () => ({
        status: "needs_review",
        reason: "unused",
        engine: "apple",
      }),
      [{ id: "tag-robin", name: "Robin's note", color: "#4A90D9" }]
    );

    const legacyNote = await repo.createRawNote({
      id: "note-legacy",
      rawText: "La Placita $50 dinner",
      capturedAt: "2026-12-05T19:00:00Z",
    });
    await repo.save({
      ...legacyNote,
      status: "matched",
      store: "La Placita",
      approximateAmount: 50,
      purchasedAt: "2026-12-05",
      primaryCategoryId: "cat-sporting",
      conciseNote: "Dinner",
      claim: {
        monarchTransactionId: "txn-legacy",
        originalCategoryId: "cat-groceries",
        originalNote: "",
        originalNeedsReview: false,
        originalTagIds: [],
        appliedNote: "Dinner",
        appliedTagId: "tag-robin",
        claimedAt: "2026-12-05T19:05:00Z",
      },
    });

    // runSync backfills missing matchedAccountName/matchedAmount/matchedDate on legacy claims
    await sync.runSync({ now: "2026-12-06T10:00:00Z" });
    const backfilled = (await repo.getById("note-legacy"))!;
    expect(backfilled.claim?.matchedAccountName).toBe("Chase Sapphire");
    expect(backfilled.claim?.matchedAmount).toBe(-58.4);
    expect(backfilled.claim?.matchedDate).toBe("2026-12-05");
    expect(backfilled.claim?.matchedCategoryName).toBe("Groceries");

    // Simulate user editing the transaction directly in Monarch (e.g. category changed & amount adjusted)
    monarch.transactions.set("txn-legacy", {
      ...monarch.transactions.get("txn-legacy")!,
      amount: -62.0,
      categoryId: "cat-sporting",
      categoryName: "Sporting Goods",
      pending: false,
    });

    const refreshed = await sync.refreshMatchedNote(
      "note-legacy",
      "2026-12-06T11:00:00Z"
    );
    expect(refreshed.claim?.matchedAmount).toBe(-62.0);
    expect(refreshed.claim?.matchedCategoryName).toBe("Sporting Goods");
    expect(refreshed.primaryCategoryId).toBe("cat-sporting");

    // Clearing category to null in Monarch clears cached matchedCategoryId & matchedCategoryName
    monarch.transactions.set("txn-legacy", {
      ...monarch.transactions.get("txn-legacy")!,
      categoryId: null,
      categoryName: null,
    });
    const cleared = await sync.refreshMatchedNote(
      "note-legacy",
      "2026-12-06T11:05:00Z"
    );
    expect(cleared.claim?.matchedCategoryId).toBeNull();
    expect(cleared.claim?.matchedCategoryName).toBeNull();
    expect(cleared.primaryCategoryId).toBeNull();

    // Concurrent delete while refreshMatchedNote is in flight must not resurrect the note
    const originalGetTxn = monarch.client.getTransaction.bind(monarch.client);
    monarch.client.getTransaction = async (id: string) => {
      const txn = await originalGetTxn(id);
      await repo.delete("note-legacy");
      return txn;
    };
    await sync.refreshMatchedNote("note-legacy", "2026-12-06T11:10:00Z");
    expect(await repo.getById("note-legacy")).toBeNull();
  });

  it("ignores transactions from excluded Monarch accounts during runSync", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-robin-amz",
          date: "2026-12-06",
          amount: -45.0,
          pending: false,
          accountId: "acc-robin-amazon",
          accountName: "Robin Amazon",
          merchantName: "AMAZON.COM*1111",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Amazon",
          approximateAmount: 45,
          purchasedAt: "2026-12-06",
          parts: [
            {
              categoryId: "cat-groceries",
              amount: 45,
              description: "USB cable",
            },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "USB cable",
        },
      }),
      [],
      async () => ["acc-robin-amazon"]
    );

    await repo.createRawNote({
      id: "note-amz",
      rawText: "Amazon $45 usb cable",
      capturedAt: "2026-12-06T12:00:00Z",
    });

    const res1 = await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(res1.matchedCount).toBe(0);
    expect((await repo.getById("note-amz"))?.status).toBe(
      "parsed_pending_match"
    );

    // Once Joe's own Amazon charge arrives, it links cleanly to Joe's card
    monarch.transactions.set("txn-joe-amz", {
      id: "txn-joe-amz",
      date: "2026-12-06",
      amount: -45.12,
      pending: false,
      accountId: "acc-joe-amazon",
      accountName: "Joe Amazon",
      merchantName: "AMAZON.COM*2222",
      categoryId: "cat-groceries",
      notes: "",
      tags: [],
      needsReview: false,
    });

    const res2 = await sync.runSync({ now: "2026-12-06T13:00:00Z" });
    expect(res2.matchedCount).toBe(1);
    const linked = (await repo.getById("note-amz"))!;
    expect(linked.status).toBe("matched");
    expect(linked.claim?.monarchTransactionId).toBe("txn-joe-amz");
  });

  it("waits for a pending charge to post before splitting, then writes per-part notes and person tags to every split child", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-walmart-1",
          date: "2026-12-06",
          amount: -104.37,
          pending: true,
          merchantName: "WALMART SUPERCENTER",
          categoryId: "cat-groceries",
          notes: "Bank memo",
          tags: [{ id: "tag-existing", name: "Household", color: "#999" }],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Walmart",
          approximateAmount: 100,
          purchasedAt: "2026-12-06",
          parts: [
            {
              categoryId: "cat-clothing",
              amount: 40,
              description: "Kids clothing",
            },
            {
              categoryId: "cat-groceries",
              amount: null,
              description: "Weekly groceries",
            },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Clothing ($40) and groceries",
        },
      }),
      [{ id: "tag-existing", name: "Household", color: "#999" }]
    );

    await repo.createRawNote({
      id: "note-split-1",
      rawText:
        "I spent about $100 at Walmart and I want $40 to go to clothing and the rest to grocery",
      capturedAt: "2026-12-06T12:00:00Z",
    });

    // While pending, split note must NOT match or split yet
    const r1 = await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(r1.matchedCount).toBe(0);
    expect(monarch.splitCalls).toHaveLength(0);
    expect((await repo.getById("note-split-1"))?.status).toBe(
      "parsed_pending_match"
    );

    // Once posted, next sync claims and splits into exact -$40.00 and -$64.37
    monarch.transactions.get("txn-walmart-1")!.pending = false;
    const r2 = await sync.runSync({ now: "2026-12-07T12:00:00Z" });
    expect(r2.matchedCount).toBe(1);
    expect(monarch.splitCalls).toHaveLength(1);
    expect(monarch.splitCalls[0]).toEqual({
      transactionId: "txn-walmart-1",
      splits: [
        {
          merchantName: "WALMART SUPERCENTER",
          amount: -40,
          categoryId: "cat-clothing",
        },
        {
          merchantName: "WALMART SUPERCENTER",
          amount: -64.37,
          categoryId: "cat-groceries",
        },
      ],
    });

    const saved = (await repo.getById("note-split-1"))!;
    expect(saved.status).toBe("matched");
    expect(saved.claim?.appliedSplits).toHaveLength(2);
    expect(saved.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -40, -64.37,
    ]);

    // Every split child has its own appended note + existing tags + Robin's note tag
    const child1 = monarch.transactions.get(
      saved.claim!.appliedSplits![0]!.monarchTransactionId
    )!;
    const child2 = monarch.transactions.get(
      saved.claim!.appliedSplits![1]!.monarchTransactionId
    )!;
    expect(child1.notes).toBe("Bank memo\nKids clothing");
    expect(child2.notes).toBe("Bank memo\nWeekly groceries");
    expect(child1.tags.map((t) => t.name)).toEqual([
      "Household",
      "Robin's note",
    ]);
    expect(child2.tags.map((t) => t.name)).toEqual([
      "Household",
      "Robin's note",
    ]);
  });

  it("marks split note as needs_review without touching Monarch when fixed amount exceeds actual total and no spoken total was given", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-walmart-small",
          date: "2026-12-06",
          amount: -35.0,
          pending: false,
          merchantName: "WALMART",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Walmart",
          approximateAmount: null,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-clothing", amount: 40, description: "Clothing" },
            {
              categoryId: "cat-groceries",
              amount: null,
              description: "Groceries",
            },
          ],
          primaryCategoryId: "cat-clothing",
          conciseNote: "Clothing and groceries",
        },
      })
    );

    await repo.createRawNote({
      id: "note-oversplit",
      rawText: "Walmart $40 clothing and the rest groceries",
      capturedAt: "2026-12-06T12:00:00Z",
    });

    const res = await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(res.matchedCount).toBe(0);
    expect(monarch.splitCalls).toHaveLength(0);
    expect(monarch.updateCalls).toHaveLength(0);
    const saved = (await repo.getById("note-oversplit"))!;
    expect(saved.status).toBe("needs_review");
    expect(saved.parseError).toContain("exceed");
  });

  it("defers splitting on a tie until confirmTie is called", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-w1",
          date: "2026-12-06",
          amount: -102.0,
          pending: false,
          merchantName: "WALMART",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
        {
          id: "txn-w2",
          date: "2026-12-06",
          amount: -102.5,
          pending: false,
          merchantName: "WALMART",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Walmart",
          approximateAmount: 102,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-clothing", amount: 40, description: "Clothing" },
            {
              categoryId: "cat-groceries",
              amount: null,
              description: "Groceries",
            },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Clothing and groceries",
        },
      })
    );

    await repo.createRawNote({
      id: "note-split-tie",
      rawText: "Spent $102 at Walmart, $40 clothing rest groceries",
      capturedAt: "2026-12-06T12:00:00Z",
    });

    const res = await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(res.tieCount).toBe(1);
    expect(monarch.splitCalls).toHaveLength(0);

    const tied = (await repo.getById("note-split-tie"))!;
    expect(tied.status).toBe("matched_tie");
    expect(tied.claim?.appliedSplits).toBeUndefined();

    const confirmed = await sync.confirmTie("note-split-tie", "2026-12-06T12:10:00Z");
    expect(confirmed.status).toBe("matched");
    expect(monarch.splitCalls).toHaveLength(1);
    expect(confirmed.claim?.appliedSplits).toHaveLength(2);
    expect(confirmed.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -40, -62,
    ]);
  });

  it("un-splits and restores original Monarch fields on both unlinkTransaction and deleteNote", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-w-revert",
          date: "2026-12-06",
          amount: -100.0,
          pending: false,
          merchantName: "WALMART",
          categoryId: "cat-sporting",
          notes: "Original memo",
          tags: [{ id: "tag-orig", name: "OriginalTag", color: "#111" }],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "gemini",
        purchase: {
          store: "Walmart",
          approximateAmount: 100,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-clothing", amount: 40, description: "Clothing" },
            {
              categoryId: "cat-groceries",
              amount: null,
              description: "Groceries",
            },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Clothing and groceries",
        },
      }),
      [{ id: "tag-orig", name: "OriginalTag", color: "#111" }]
    );

    await repo.createRawNote({
      id: "note-split-unlink",
      rawText: "Walmart $100, $40 clothing rest groceries",
      capturedAt: "2026-12-06T12:00:00Z",
    });
    await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(monarch.splitCalls).toHaveLength(1);

    // Unlink un-splits and restores parent
    const unlinked = await sync.unlinkTransaction("note-split-unlink");
    expect(unlinked.status).toBe("parsed_pending_match");
    expect(unlinked.claim).toBeNull();
    expect(monarch.splitCalls.at(-1)).toEqual({
      transactionId: "txn-w-revert",
      splits: [],
    });
    const restoredAfterUnlink = monarch.transactions.get("txn-w-revert")!;
    expect(restoredAfterUnlink.categoryId).toBe("cat-sporting");
    expect(restoredAfterUnlink.notes).toBe("Original memo");
    expect(restoredAfterUnlink.tags.map((t) => t.id)).toEqual(["tag-orig"]);

    // Re-link manually, then deleteNote should also un-split and restore parent
    await sync.linkTransaction("note-split-unlink", "txn-w-revert");
    expect((await repo.getById("note-split-unlink"))?.claim?.appliedSplits).toHaveLength(2);

    await sync.deleteNote("note-split-unlink");
    expect(await repo.getById("note-split-unlink")).toBeNull();
    expect(monarch.splitCalls.at(-1)).toEqual({
      transactionId: "txn-w-revert",
      splits: [],
    });
    const restoredAfterDelete = monarch.transactions.get("txn-w-revert")!;
    expect(restoredAfterDelete.categoryId).toBe("cat-sporting");
    expect(restoredAfterDelete.notes).toBe("Original memo");
    expect(restoredAfterDelete.tags.map((t) => t.id)).toEqual(["tag-orig"]);
  });

  it("updates Monarch splits when editing parts, converting single -> split, and collapsing split -> single", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-edit-split",
          date: "2026-12-06",
          amount: -100.0,
          pending: false,
          merchantName: "WALMART",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Walmart",
          approximateAmount: 100,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-groceries", amount: 100, description: "Groceries" },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Groceries",
        },
      })
    );

    await repo.createRawNote({
      id: "note-convert",
      rawText: "Walmart $100 groceries",
      capturedAt: "2026-12-06T12:00:00Z",
    });
    await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect(monarch.splitCalls).toHaveLength(0);

    // 1. Convert matched single note -> split via editNote
    const nowSplit = await sync.editNote("note-convert", {
      parts: [
        { categoryId: "cat-clothing", amount: 30, description: "Shirt" },
        { categoryId: "cat-groceries", amount: null, description: "Food" },
      ],
    });
    expect(monarch.splitCalls).toHaveLength(1);
    expect(nowSplit.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -30, -70,
    ]);

    // 2. Edit split amounts -> re-splits in Monarch
    const editedSplit = await sync.editNote("note-convert", {
      parts: [
        { categoryId: "cat-clothing", amount: 45, description: "Jacket" },
        { categoryId: "cat-groceries", amount: null, description: "Groceries" },
      ],
    });
    expect(monarch.splitCalls).toHaveLength(2);
    expect(editedSplit.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -45, -55,
    ]);

    // 3. Collapse split -> single note -> un-splits in Monarch and updates parent
    const backToSingle = await sync.editNote("note-convert", {
      parts: [
        { categoryId: "cat-groceries", amount: 100, description: "All groceries" },
      ],
      primaryCategoryId: "cat-groceries",
      conciseNote: "All groceries",
    });
    expect(monarch.splitCalls).toHaveLength(3);
    expect(monarch.splitCalls[2]).toEqual({
      transactionId: "txn-edit-split",
      splits: [],
    });
    expect(backToSingle.claim?.appliedSplits).toBeUndefined();
    const parent = monarch.transactions.get("txn-edit-split")!;
    expect(parent.categoryId).toBe("cat-groceries");
    expect(parent.notes).toBe("All groceries");
  });

  it("allows converting a note matched while pending into a split once the live Monarch transaction has posted", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-pending-then-posted",
          date: "2026-12-06",
          amount: -100.0,
          pending: true,
          merchantName: "WALMART",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Walmart",
          approximateAmount: 100,
          purchasedAt: "2026-12-06",
          parts: [
            { categoryId: "cat-groceries", amount: 100, description: "Groceries" },
          ],
          primaryCategoryId: "cat-groceries",
          conciseNote: "Groceries",
        },
      })
    );

    await repo.createRawNote({
      id: "note-pend-to-split",
      rawText: "Walmart $100 groceries",
      capturedAt: "2026-12-06T12:00:00Z",
    });
    await sync.runSync({ now: "2026-12-06T12:05:00Z" });
    expect((await repo.getById("note-pend-to-split"))?.claim?.matchedPending).toBe(
      true
    );

    // Still pending -> converting to split must be rejected
    await expect(
      sync.editNote("note-pend-to-split", {
        parts: [
          { categoryId: "cat-clothing", amount: 40, description: "Clothing" },
          { categoryId: "cat-groceries", amount: null, description: "Groceries" },
        ],
      })
    ).rejects.toThrow("post");

    // Once posted live in Monarch (even while local matchedPending is still stale true), editNote succeeds!
    monarch.transactions.get("txn-pending-then-posted")!.pending = false;
    const split = await sync.editNote("note-pend-to-split", {
      parts: [
        { categoryId: "cat-clothing", amount: 40, description: "Clothing" },
        { categoryId: "cat-groceries", amount: null, description: "Groceries" },
      ],
    });
    expect(split.claim?.matchedPending).toBe(false);
    expect(split.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -40, -60,
    ]);
  });

  it("re-matches a note on the same sync when its previously matched pending transaction disappears and a new posted transaction appears", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-cineplanet-pending",
          date: "2026-12-18",
          amount: -14.5,
          pending: true,
          merchantName: "CINEPLANET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Cineplanet",
          approximateAmount: 14.5,
          purchasedAt: "2026-12-18",
          parts: [
            {
              categoryId: "cat-sporting",
              amount: 14.5,
              description: "popcorn",
            },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "popcorn",
        },
      })
    );

    await repo.createRawNote({
      id: "note-cineplanet",
      rawText: "Cineplanet $14.50 popcorn entertainment",
      capturedAt: "2026-12-18T19:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T19:05:00Z" });
    expect((await repo.getById("note-cineplanet"))?.claim?.monarchTransactionId).toBe(
      "txn-cineplanet-pending"
    );

    // Monarch deletes the pending transaction and posts a brand-new ID without Spent It edits
    monarch.transactions.delete("txn-cineplanet-pending");
    monarch.transactions.set("txn-cineplanet-posted", {
      id: "txn-cineplanet-posted",
      date: "2026-12-19",
      amount: -14.5,
      pending: false,
      merchantName: "CINEPLANET",
      categoryId: "cat-groceries",
      notes: "",
      tags: [],
      needsReview: false,
    });

    await sync.runSync({ now: "2026-12-19T12:00:00Z" });

    const healed = await repo.getById("note-cineplanet");
    expect(healed?.status).toBe("matched");
    expect(healed?.claim?.monarchTransactionId).toBe("txn-cineplanet-posted");
    expect(healed?.claim?.matchedPending).toBe(false);
    expect(healed?.excludedTransactionIds).toEqual([]);

    const posted = monarch.transactions.get("txn-cineplanet-posted")!;
    expect(posted.categoryId).toBe("cat-sporting");
    expect(posted.notes).toBe("popcorn");
    expect(posted.tags.map((t) => t.name)).toContain("Robin's note");
  });

  it("redirects claim.monarchTransactionId and re-applies edits when redirectPosted returns a new ID missing the Spent It tag", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-pend-redirect",
          date: "2026-12-18",
          amount: -14.5,
          pending: true,
          merchantName: "CINEPLANET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Cineplanet",
          approximateAmount: 14.5,
          purchasedAt: "2026-12-18",
          parts: [
            {
              categoryId: "cat-sporting",
              amount: 14.5,
              description: "popcorn",
            },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "popcorn",
        },
      })
    );

    await repo.createRawNote({
      id: "note-redirect",
      rawText: "Cineplanet $14.50 popcorn entertainment",
      capturedAt: "2026-12-18T19:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T19:05:00Z" });

    // Simulate Monarch's getTransaction(oldId, { redirectPosted: true }) returning a brand-new posted txn
    const postedTxn = {
      id: "txn-post-redirect",
      date: "2026-12-19",
      amount: -14.5,
      pending: false,
      merchantName: "CINEPLANET",
      categoryId: "cat-groceries",
      notes: "card auth 123",
      tags: [],
      needsReview: false,
    };
    monarch.transactions.delete("txn-pend-redirect");
    monarch.transactions.set(postedTxn.id, postedTxn);
    stubRedirect(monarch, "txn-pend-redirect", "txn-post-redirect");

    await sync.runSync({ now: "2026-12-19T12:00:00Z" });

    const healed = await repo.getById("note-redirect");
    expect(healed?.status).toBe("matched");
    expect(healed?.claim?.monarchTransactionId).toBe("txn-post-redirect");
    expect(healed?.claim?.matchedPending).toBe(false);
    expect(healed?.claim?.originalNote).toBe("card auth 123");
    expect(healed?.claim?.originalCategoryId).toBe("cat-groceries");

    const updated = monarch.transactions.get("txn-post-redirect")!;
    expect(updated.categoryId).toBe("cat-sporting");
    expect(updated.notes).toBe("card auth 123\npopcorn");
    expect(updated.tags.map((t) => t.name)).toContain("Robin's note");

    // Unlink cleanly reverts the redirected posted transaction to its original state
    await sync.unlinkTransaction("note-redirect", "2026-12-19T12:05:00Z");
    const reverted = monarch.transactions.get("txn-post-redirect")!;
    expect(reverted.categoryId).toBe("cat-groceries");
    expect(reverted.notes).toBe("card auth 123");
    expect(reverted.tags).toEqual([]);
  });

  it("updates claim.monarchTransactionId without overwriting Monarch edits when redirectPosted returns a tagged transaction", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-pend-keep",
          date: "2026-12-18",
          amount: -20,
          pending: true,
          merchantName: "TARGET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Target",
          approximateAmount: 20,
          purchasedAt: "2026-12-18",
          parts: [
            { categoryId: "cat-clothing", amount: 20, description: "socks" },
          ],
          primaryCategoryId: "cat-clothing",
          conciseNote: "socks",
        },
      })
    );

    await repo.createRawNote({
      id: "note-keep",
      rawText: "Target $20 socks",
      capturedAt: "2026-12-18T15:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T15:05:00Z" });
    const tag = monarch.tags[0]!;

    // Posted txn carries the person tag AND a manual user edit in Monarch
    monarch.transactions.delete("txn-pend-keep");
    monarch.transactions.set("txn-post-keep", {
      id: "txn-post-keep",
      date: "2026-12-19",
      amount: -21.5,
      pending: false,
      merchantName: "TARGET",
      categoryId: "cat-groceries",
      notes: "socks + milk (edited in Monarch)",
      tags: [tag],
      needsReview: false,
    });
    stubRedirect(monarch, "txn-pend-keep", "txn-post-keep");

    const updateCallsBefore = monarch.updateCalls.length;
    await sync.runSync({ now: "2026-12-19T12:00:00Z" });

    expect(monarch.updateCalls.length).toBe(updateCallsBefore);
    const healed = await repo.getById("note-keep");
    expect(healed?.claim?.monarchTransactionId).toBe("txn-post-keep");
    expect(healed?.claim?.matchedPending).toBe(false);
    expect(healed?.claim?.matchedAmount).toBe(-21.5);
    expect(healed?.primaryCategoryId).toBe("cat-groceries");
    expect(monarch.transactions.get("txn-post-keep")?.notes).toBe(
      "socks + milk (edited in Monarch)"
    );
  });

  it("preserves matched_tie status and needsReview when re-applying to a redirected tie transaction", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-tie-a-pend",
          date: "2026-12-18",
          amount: -30,
          pending: true,
          merchantName: "TARGET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
        {
          id: "txn-tie-b-pend",
          date: "2026-12-18",
          amount: -30,
          pending: true,
          merchantName: "TARGET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Target",
          approximateAmount: 30,
          purchasedAt: "2026-12-18",
          parts: [
            { categoryId: "cat-clothing", amount: 30, description: "shirt" },
          ],
          primaryCategoryId: "cat-clothing",
          conciseNote: "shirt",
        },
      })
    );

    await repo.createRawNote({
      id: "note-tie-redirect",
      rawText: "Target $30 shirt",
      capturedAt: "2026-12-18T15:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T15:05:00Z" });
    const tied = await repo.getById("note-tie-redirect");
    expect(tied?.status).toBe("matched_tie");
    const oldTieId = tied!.claim!.monarchTransactionId;

    monarch.transactions.delete(oldTieId);
    monarch.transactions.set("txn-tie-a-post", {
      id: "txn-tie-a-post",
      date: "2026-12-19",
      amount: -30,
      pending: false,
      merchantName: "TARGET",
      categoryId: "cat-groceries",
      notes: "",
      tags: [],
      needsReview: false,
    });
    stubRedirect(monarch, oldTieId, "txn-tie-a-post");

    await sync.runSync({ now: "2026-12-19T12:00:00Z" });

    const healed = await repo.getById("note-tie-redirect");
    expect(healed?.status).toBe("matched_tie");
    expect(healed?.claim?.monarchTransactionId).toBe("txn-tie-a-post");
    expect(monarch.transactions.get("txn-tie-a-post")?.needsReview).toBe(true);
    expect(monarch.transactions.get("txn-tie-a-post")?.categoryId).toBe(
      "cat-clothing"
    );
  });

  it("reuses healing logic in refreshMatchedNote when a matched transaction disappears", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-gone-on-open",
          date: "2026-12-18",
          amount: -14.5,
          pending: false,
          merchantName: "CINEPLANET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Cineplanet",
          approximateAmount: 14.5,
          purchasedAt: "2026-12-18",
          parts: [
            {
              categoryId: "cat-sporting",
              amount: 14.5,
              description: "popcorn",
            },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "popcorn",
        },
      })
    );

    await repo.createRawNote({
      id: "note-gone-on-open",
      rawText: "Cineplanet $14.50 popcorn",
      capturedAt: "2026-12-18T19:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T19:05:00Z" });
    monarch.transactions.delete("txn-gone-on-open");

    const refreshed = await sync.refreshMatchedNote(
      "note-gone-on-open",
      "2026-12-19T12:00:00Z"
    );
    expect(refreshed.status).toBe("parsed_pending_match");
    expect(refreshed.claim).toBeNull();
  });

  it("updates matchedPending to false without overwriting edits when a pending transaction posts with the same ID", async () => {
    const { repo, monarch, sync } = await setupHarness(
      [
        {
          id: "txn-same-id-post",
          date: "2026-12-18",
          amount: -14.5,
          pending: true,
          merchantName: "CINEPLANET",
          categoryId: "cat-groceries",
          notes: "",
          tags: [],
          needsReview: false,
        },
      ],
      async () => ({
        status: "parsed",
        engine: "apple",
        purchase: {
          store: "Cineplanet",
          approximateAmount: 14.5,
          purchasedAt: "2026-12-18",
          parts: [
            {
              categoryId: "cat-sporting",
              amount: 14.5,
              description: "popcorn",
            },
          ],
          primaryCategoryId: "cat-sporting",
          conciseNote: "popcorn",
        },
      })
    );

    await repo.createRawNote({
      id: "note-same-id",
      rawText: "Cineplanet $14.50 popcorn",
      capturedAt: "2026-12-18T19:00:00Z",
    });
    await sync.runSync({ now: "2026-12-18T19:05:00Z" });
    expect((await repo.getById("note-same-id"))?.claim?.matchedPending).toBe(
      true
    );

    const txn = monarch.transactions.get("txn-same-id-post")!;
    txn.pending = false;
    txn.date = "2026-12-19";
    txn.notes = "popcorn (edited)";
    const updateCallsBefore = monarch.updateCalls.length;

    await sync.runSync({ now: "2026-12-19T12:00:00Z" });

    expect(monarch.updateCalls.length).toBe(updateCallsBefore);
    const updated = await repo.getById("note-same-id");
    expect(updated?.claim?.monarchTransactionId).toBe("txn-same-id-post");
    expect(updated?.claim?.matchedPending).toBe(false);
    expect(updated?.claim?.matchedDate).toBe("2026-12-19");
    expect(txn.notes).toBe("popcorn (edited)");
  });
});
