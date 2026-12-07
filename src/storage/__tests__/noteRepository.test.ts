import { describe, expect, it } from "vitest";
import { createNodeSqliteExecutor } from "../nodeSqliteExecutor.ts";
import { createNoteRepository } from "../noteRepository.ts";

async function setupRepo() {
  const executor = createNodeSqliteExecutor(":memory:");
  const repo = createNoteRepository(executor);
  await repo.init();
  return repo;
}

describe("NoteRepository (SQLite)", () => {
  it("creates a raw spoken note and retrieves it by ID", async () => {
    const repo = await setupRepo();

    const created = await repo.createRawNote({
      id: "note-1",
      rawText: "Just went to Walmart, about $50 on sporting goods",
      capturedAt: "2026-12-05T18:30:00Z",
    });

    expect(created.status).toBe("raw_pending_parse");
    expect(created.rawText).toBe(
      "Just went to Walmart, about $50 on sporting goods"
    );
    expect(created.claim).toBeNull();
    expect(created.parts).toEqual([]);

    const fetched = await repo.getById("note-1");
    expect(fetched).toEqual(created);
  });

  it("persists parsed details, parts, and pre-claim snapshot across saves and supports delete", async () => {
    const repo = await setupRepo();
    const note = await repo.createRawNote({
      id: "note-2",
      rawText: "Costco $120 groceries and $30 dog food",
      capturedAt: "2026-12-05T18:30:00Z",
    });

    await repo.save({
      ...note,
      status: "matched_tie",
      parserEngine: "apple",
      store: "Costco",
      approximateAmount: 120,
      purchasedAt: "2026-12-05",
      primaryCategoryId: "cat-groceries",
      conciseNote: "Groceries; also ~$30 dog food",
      parts: [
        { categoryId: "cat-groceries", amount: 90, description: "groceries" },
        { categoryId: "cat-pets", amount: 30, description: "dog food" },
      ],
      claim: {
        monarchTransactionId: "txn-99",
        originalCategoryId: "cat-uncat",
        originalNote: "Bank memo",
        originalNeedsReview: false,
        originalTagIds: ["tag-existing"],
        appliedNote: "Groceries; also ~$30 dog food",
        appliedTagId: "tag-robin",
        claimedAt: "2026-12-05T18:35:00Z",
      },
      updatedAt: "2026-12-05T18:35:00Z",
    });

    const reloaded = await repo.getById("note-2");
    expect(reloaded?.status).toBe("matched_tie");
    expect(reloaded?.parts).toHaveLength(2);
    expect(reloaded?.claim?.monarchTransactionId).toBe("txn-99");
    expect(reloaded?.claim?.originalTagIds).toEqual(["tag-existing"]);

    await repo.delete("note-2");
    expect(await repo.getById("note-2")).toBeNull();
  });

  it("lists notes filtered by status", async () => {
    const repo = await setupRepo();
    const n1 = await repo.createRawNote({
      id: "n1",
      rawText: "Target $20",
      capturedAt: "2026-12-05T10:00:00Z",
    });
    const n2 = await repo.createRawNote({
      id: "n2",
      rawText: "Walmart $50",
      capturedAt: "2026-12-05T11:00:00Z",
    });
    await repo.save({ ...n2, status: "parsed_pending_match", store: "Walmart" });

    const pendingParse = await repo.listByStatuses(["raw_pending_parse"]);
    expect(pendingParse.map((n) => n.id)).toEqual([n1.id]);

    const pendingMatch = await repo.listByStatuses(["parsed_pending_match"]);
    expect(pendingMatch.map((n) => n.id)).toEqual([n2.id]);
  });

  it("groups home sections with Needs Attention pinned, Today, and Recent back to 1st of month when longer than 14 days", async () => {
    const repo = await setupRepo();

    const oldRed = await repo.createRawNote({
      id: "old-red",
      rawText: "Old tie",
      capturedAt: "2026-10-15T12:00:00Z",
    });
    await repo.save({ ...oldRed, status: "matched_tie" });

    const todayMatched = await repo.createRawNote({
      id: "today-ok",
      rawText: "Today coffee",
      capturedAt: "2026-12-25T09:00:00Z",
    });
    await repo.save({ ...todayMatched, status: "matched" });

    const firstOfMonth = await repo.createRawNote({
      id: "dec-1",
      rawText: "Dec 1 purchase",
      capturedAt: "2026-12-01T14:00:00Z",
    });
    await repo.save({ ...firstOfMonth, status: "matched" });

    const beforeFirstOfMonth = await repo.createRawNote({
      id: "nov-30",
      rawText: "Nov 30 purchase",
      capturedAt: "2026-11-30T23:00:00Z",
    });
    await repo.save({ ...beforeFirstOfMonth, status: "matched" });

    const sections = await repo.getHomeSections("2026-12-25");
    expect(sections.needsAttention.map((n) => n.id)).toEqual(["old-red"]);
    expect(sections.today.map((n) => n.id)).toEqual(["today-ok"]);
    expect(sections.recent.map((n) => n.id)).toEqual(["dec-1"]);
  });

  it("reaches back 14 days into the previous month when 14 days is longer than 1st of month", async () => {
    const repo = await setupRepo();

    const day14Back = await repo.createRawNote({
      id: "nov-19",
      rawText: "Nov 19 purchase",
      capturedAt: "2026-11-19T10:00:00Z",
    });
    await repo.save({ ...day14Back, status: "matched" });

    const day15Back = await repo.createRawNote({
      id: "nov-18",
      rawText: "Nov 18 purchase",
      capturedAt: "2026-11-18T10:00:00Z",
    });
    await repo.save({ ...day15Back, status: "matched" });

    const sections = await repo.getHomeSections("2026-12-03");
    expect(sections.recent.map((n) => n.id)).toEqual(["nov-19"]);
  });

  it("stores and retrieves sync metadata for the failure banner", async () => {
    const repo = await setupRepo();
    expect(await repo.getSyncMetadata()).toEqual({
      lastSyncSucceededAt: null,
      lastSyncError: null,
    });

    await repo.setSyncMetadata({
      lastSyncSucceededAt: "2026-12-05T18:00:00Z",
      lastSyncError: "Monarch session expired",
    });

    expect(await repo.getSyncMetadata()).toEqual({
      lastSyncSucceededAt: "2026-12-05T18:00:00Z",
      lastSyncError: "Monarch session expired",
    });
  });

  it("persists matched Monarch metadata, tieCandidateIds, and excludedTransactionIds, and migrates v1 tables cleanly", async () => {
    // Simulate an existing v1.0.0 SQLite database before the new columns existed
    const executor = createNodeSqliteExecutor(":memory:");
    await executor.exec(`
      CREATE TABLE purchase_notes (
        id TEXT PRIMARY KEY,
        raw_text TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        status TEXT NOT NULL,
        parse_error TEXT,
        parser_engine TEXT,
        store TEXT,
        approximate_amount REAL,
        purchased_at TEXT,
        primary_category_id TEXT,
        concise_note TEXT,
        parts_json TEXT NOT NULL,
        claim_json TEXT,
        updated_at TEXT NOT NULL
      );
      INSERT INTO purchase_notes VALUES (
        'legacy-1', 'Walmart $50', '2026-12-05T10:00:00Z', 'matched',
        NULL, 'gemini', 'Walmart', 50, '2026-12-05', 'cat-1', 'Groceries',
        '[]', '{"monarchTransactionId":"txn-old","originalCategoryId":null,"originalNote":"","originalNeedsReview":false,"originalTagIds":[],"appliedNote":"Groceries","appliedTagId":"tag-1","claimedAt":"2026-12-05T10:05:00Z"}',
        '2026-12-05T10:05:00Z'
      );
    `);

    const repo = createNoteRepository(executor);
    await repo.init();

    const legacy = await repo.getById("legacy-1");
    expect(legacy?.excludedTransactionIds).toEqual([]);
    expect(legacy?.tieCandidateIds).toEqual([]);
    expect(legacy?.claim?.monarchTransactionId).toBe("txn-old");

    await repo.save({
      ...legacy!,
      excludedTransactionIds: ["txn-wrong-1"],
      tieCandidateIds: ["txn-a", "txn-b"],
      claim: {
        ...legacy!.claim!,
        matchedMerchantName: "WM SUPERCENTER",
        matchedAccountName: "Chase Sapphire",
        matchedAmount: -52.34,
        matchedDate: "2026-12-05",
        matchedCategoryId: "cat-1",
        matchedCategoryName: "Groceries",
        matchedPending: false,
      },
    });

    const reloaded = await repo.getById("legacy-1");
    expect(reloaded?.excludedTransactionIds).toEqual(["txn-wrong-1"]);
    expect(reloaded?.tieCandidateIds).toEqual(["txn-a", "txn-b"]);
    expect(reloaded?.claim?.matchedAccountName).toBe("Chase Sapphire");
    expect(reloaded?.claim?.matchedAmount).toBe(-52.34);
    expect(reloaded?.claim?.matchedDate).toBe("2026-12-05");
    expect(reloaded?.claim?.matchedCategoryName).toBe("Groceries");
    expect(reloaded?.claim?.matchedPending).toBe(false);
  });
});
