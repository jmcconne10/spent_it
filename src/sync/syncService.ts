import { merchantSimilarity } from "../matcher/aliases.ts";
import {
  hasPersonNoteTag,
  isPastMatchWindow,
  MATCH_WINDOW_DAYS_BACK,
  MATCH_WINDOW_DAYS_FORWARD,
  matchNote,
} from "../matcher/matchNote.ts";
import {
  computeSplitPlan,
  isSplitParts,
  selectPrimaryPart,
  type PlannedSplitLine,
} from "../matcher/splitMath.ts";
import {
  MonarchSessionExpiredError,
  type MonarchClient,
  type MonarchSplitTransaction,
  type MonarchTransaction,
} from "../monarch/types.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParsedPurchasePart,
} from "../parser/types.ts";
import type {
  AppliedSplitSnapshot,
  NoteRepository,
  PreClaimSnapshot,
  PurchaseNote,
} from "../storage/types.ts";

export interface SyncServiceOptions {
  repo: NoteRepository;
  monarch: MonarchClient;
  parser: NoteParser;
  getBaseCategoryGuide: () => Promise<string>;
  tagNameOverride?: () => Promise<string | null>;
  getExcludedAccountIds?: () => Promise<string[]>;
  onLog?: (message: string, level?: "info" | "warn" | "error") => void;
}

export interface RunSyncOptions {
  now?: string;
  dryRun?: boolean;
}

export interface PlannedWrite {
  noteId: string;
  transactionId: string;
  categoryId: string;
  appendedNote: string;
  tagName: string;
  isTie: boolean;
}

export interface SyncRunResult {
  ok: boolean;
  parsedCount: number;
  matchedCount: number;
  tieCount: number;
  neverMatchedCount: number;
  plannedWrites: PlannedWrite[];
  error: string | null;
  isAuthError: boolean;
}

export interface EditNoteUpdates {
  store?: string;
  approximateAmount?: number | null;
  purchasedAt?: string;
  primaryCategoryId?: string;
  conciseNote?: string;
  parts?: ParsedPurchasePart[];
}

export interface SyncService {
  runSync(options?: RunSyncOptions): Promise<SyncRunResult>;
  editNote(
    noteId: string,
    updates: EditNoteUpdates,
    now?: string
  ): Promise<PurchaseNote>;
  confirmTie(noteId: string, now?: string): Promise<PurchaseNote>;
  linkTransaction(
    noteId: string,
    transactionId: string,
    now?: string
  ): Promise<PurchaseNote>;
  unlinkTransaction(noteId: string, now?: string): Promise<PurchaseNote>;
  refreshMatchedNote(noteId: string, now?: string): Promise<PurchaseNote>;
  deleteNote(noteId: string): Promise<void>;
}

export function createSyncService(options: SyncServiceOptions): SyncService {
  const { repo, monarch, parser } = options;
  const log = options.onLog ?? (() => {});

  async function resolvePersonTagName(): Promise<string> {
    const override = (await options.tagNameOverride?.())?.trim();
    if (override) {
      return override;
    }
    const me = await monarch.getMe();
    return `${me.firstName}'s note`;
  }

  async function ensurePersonTag(tagName: string): Promise<string> {
    const tags = await monarch.getTags();
    const existing = tags.find(
      (t) => t.name.toLowerCase() === tagName.toLowerCase()
    );
    if (existing) {
      return existing.id;
    }
    const created = await monarch.createTag(tagName);
    return created.id;
  }

  async function revertClaim(claim: PreClaimSnapshot): Promise<void> {
    if (claim.appliedSplits && claim.appliedSplits.length > 0) {
      await monarch.splitTransaction(claim.monarchTransactionId, []);
    }
    await monarch.updateTransaction(claim.monarchTransactionId, {
      categoryId: claim.originalCategoryId,
      notes: claim.originalNote,
      needsReview: claim.originalNeedsReview,
      tagIds: claim.originalTagIds,
    });
  }

  async function applySplitPlanToParent(
    note: PurchaseNote,
    parentTxn: MonarchTransaction,
    baseClaim: PreClaimSnapshot,
    planSplits: ReadonlyArray<PlannedSplitLine>,
    tagId: string,
    categoryNameById?: Map<string, string>,
    rollbackOnChildFailure = true
  ): Promise<AppliedSplitSnapshot[]> {
    const merchantName = parentTxn.merchantName || note.store || "Purchase";
    const createdChildren = await monarch.splitTransaction(
      parentTxn.id,
      planSplits.map((line) => ({
        merchantName,
        amount: line.amount,
        categoryId: line.categoryId,
      }))
    );

    const paired = pairCreatedSplits(createdChildren, planSplits);
    const nextTagIds = Array.from(
      new Set([...baseClaim.originalTagIds, tagId])
    );
    const appliedSplits: AppliedSplitSnapshot[] = [];

    try {
      for (const { child, planned } of paired) {
        const categoryName =
          categoryNameById?.get(planned.categoryId) ??
          child.categoryName ??
          null;
        const partLabel =
          planned.description.trim() ||
          categoryName ||
          note.conciseNote ||
          note.rawText;
        const childNote = combineNotes(baseClaim.originalNote, partLabel);

        await monarch.updateTransaction(child.id, {
          notes: childNote,
          tagIds: nextTagIds,
          needsReview: false,
        });

        appliedSplits.push({
          monarchTransactionId: child.id,
          categoryId: planned.categoryId,
          categoryName,
          amount: child.amount,
          appliedNote: partLabel,
        });
      }
    } catch (err) {
      if (rollbackOnChildFailure) {
        await monarch.splitTransaction(parentTxn.id, []).catch(() => {});
      }
      throw err;
    }

    return appliedSplits;
  }

  async function claimSplitTransaction(
    note: PurchaseNote,
    txn: MonarchTransaction,
    planSplits: ReadonlyArray<PlannedSplitLine>,
    tagId: string,
    now: string,
    options?: {
      categoryNameById?: Map<string, string>;
      excludedTransactionIds?: string[];
    }
  ): Promise<PurchaseNote> {
    const appliedNote = note.conciseNote ?? note.rawText;
    const baseClaim: PreClaimSnapshot = {
      monarchTransactionId: txn.id,
      originalCategoryId: txn.categoryId,
      originalNote: txn.notes,
      originalNeedsReview: txn.needsReview,
      originalTagIds: txn.tags.map((t) => t.id),
      appliedNote,
      appliedTagId: tagId,
      claimedAt: now,
    };

    const appliedSplits = await applySplitPlanToParent(
      note,
      txn,
      baseClaim,
      planSplits,
      tagId,
      options?.categoryNameById
    );

    const claim: PreClaimSnapshot = {
      ...applyFreshTransactionToClaim(
        baseClaim,
        txn,
        options?.categoryNameById
      ),
      appliedSplits,
    };

    const updated: PurchaseNote = {
      ...note,
      status: "matched",
      parseError: null,
      claim,
      tieCandidateIds: [],
      excludedTransactionIds:
        options?.excludedTransactionIds ?? note.excludedTransactionIds,
      updatedAt: now,
    };
    await repo.save(updated);
    return updated;
  }

  async function claimTransaction(
    note: PurchaseNote,
    txn: MonarchTransaction,
    tagId: string,
    now: string,
    options?: {
      needsReviewOverride?: boolean;
      tieCandidateIds?: string[];
      categoryNameById?: Map<string, string>;
      excludedTransactionIds?: string[];
    }
  ): Promise<PurchaseNote> {
    const appliedNote = note.conciseNote ?? note.rawText;
    const originalTagIds = txn.tags.map((t) => t.id);
    const nextTagIds = Array.from(new Set([...originalTagIds, tagId]));
    const combinedNote = combineNotes(txn.notes, appliedNote);
    const targetCategoryId = note.primaryCategoryId ?? txn.categoryId;

    const updatedTxn = await monarch.updateTransaction(txn.id, {
      categoryId: targetCategoryId,
      notes: combinedNote,
      tagIds: nextTagIds,
      ...(options?.needsReviewOverride !== undefined
        ? { needsReview: options.needsReviewOverride }
        : {}),
    });

    const baseClaim: PreClaimSnapshot = {
      monarchTransactionId: txn.id,
      originalCategoryId: txn.categoryId,
      originalNote: txn.notes,
      originalNeedsReview: txn.needsReview,
      originalTagIds,
      appliedNote,
      appliedTagId: tagId,
      claimedAt: now,
    };
    const claim = applyFreshTransactionToClaim(
      baseClaim,
      {
        ...updatedTxn,
        merchantName: updatedTxn.merchantName || txn.merchantName,
        accountName: updatedTxn.accountName ?? txn.accountName ?? null,
        categoryId: updatedTxn.categoryId ?? targetCategoryId,
        categoryName:
          updatedTxn.categoryId === targetCategoryId
            ? (updatedTxn.categoryName ?? null)
            : null,
      },
      options?.categoryNameById
    );

    const updated: PurchaseNote = {
      ...note,
      status: options?.needsReviewOverride === true ? "matched_tie" : "matched",
      claim,
      tieCandidateIds: options?.tieCandidateIds ?? [],
      excludedTransactionIds:
        options?.excludedTransactionIds ?? note.excludedTransactionIds,
      updatedAt: now,
    };
    await repo.save(updated);
    return updated;
  }

  async function reconcileClaim(
    note: PurchaseNote,
    now: string,
    categoryNameById?: Map<string, string>
  ): Promise<PurchaseNote> {
    if (!note.claim) {
      return note;
    }

    const oldTxnId = note.claim.monarchTransactionId;
    const fresh = await monarch.getTransaction(oldTxnId);

    // Re-read before saving so an in-flight delete/unlink/switch is never overwritten.
    const latest = await repo.getById(note.id);
    if (!latest || latest.claim?.monarchTransactionId !== oldTxnId) {
      return latest ?? note;
    }

    if (!fresh) {
      const released: PurchaseNote = {
        ...latest,
        status: "parsed_pending_match",
        claim: null,
        tieCandidateIds: [],
        updatedAt: now,
      };
      await repo.save(released);
      log(
        `Pending Monarch txn ${oldTxnId} disappeared for "${latest.store ?? latest.rawText}"; returning to match queue.`
      );
      return released;
    }

    const hasAppliedSplits = Boolean(
      latest.claim.appliedSplits && latest.claim.appliedSplits.length > 0
    );
    const idRedirected = fresh.id !== oldTxnId;

    if (
      !hasAppliedSplits &&
      !fresh.isSplitTransaction &&
      !fresh.hasSplitTransactions &&
      !hasPersonNoteTag(fresh)
    ) {
      log(
        `Re-applying Spent It edits to ${idRedirected ? `redirected Monarch txn ${fresh.id} (was ${oldTxnId})` : `Monarch txn ${fresh.id}`} for "${latest.store ?? latest.rawText}".`
      );
      return claimTransaction(latest, fresh, latest.claim.appliedTagId, now, {
        needsReviewOverride:
          latest.status === "matched_tie" ? true : undefined,
        tieCandidateIds: latest.tieCandidateIds,
        categoryNameById,
      });
    }

    const nextClaim: PreClaimSnapshot = {
      ...applyFreshTransactionToClaim(latest.claim, fresh, categoryNameById),
      monarchTransactionId: fresh.id,
    };
    const updated: PurchaseNote = {
      ...latest,
      primaryCategoryId: hasAppliedSplits
        ? latest.primaryCategoryId
        : fresh.categoryId,
      claim: nextClaim,
      updatedAt: now,
    };
    await repo.save(updated);
    return updated;
  }

  return {
    async runSync(runOptions: RunSyncOptions = {}): Promise<SyncRunResult> {
      const now = runOptions.now ?? new Date().toISOString();
      const dryRun = runOptions.dryRun ?? false;

      let parsedCount = 0;
      let matchedCount = 0;
      let tieCount = 0;
      let neverMatchedCount = 0;
      const plannedWrites: PlannedWrite[] = [];

      try {
        const tagName = await resolvePersonTagName();
        const categories = await monarch.getCategories();
        const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
        const baseCategoryGuide = await options.getBaseCategoryGuide();

        // Phase 1: Parse raw notes
        const rawNotes = await repo.listByStatuses(["raw_pending_parse"]);
        if (rawNotes.length > 0) {
          log(`Parsing ${rawNotes.length} raw note(s)...`);
        }
        for (const note of rawNotes) {
          try {
            const parseResult = await parser.parse({
              rawText: note.rawText,
              capturedAt: note.capturedAt,
              categories,
              baseCategoryGuide,
            });

            if (parseResult.status === "needs_review") {
              log(
                `Parse needs review (${parseResult.engine}): ${parseResult.reason}`,
                "warn"
              );
              await repo.save({
                ...note,
                status: "needs_review",
                parseError: parseResult.reason,
                parserEngine: parseResult.engine,
                updatedAt: now,
              });
            } else {
              const p = parseResult.purchase;
              log(
                `Parsed via ${parseResult.engine}: store="${p.store}" amount=${p.approximateAmount ?? "none"} cat=${p.primaryCategoryId}`
              );
              await repo.save({
                ...note,
                status: "parsed_pending_match",
                parseError: null,
                parserEngine: parseResult.engine,
                store: p.store,
                approximateAmount: p.approximateAmount,
                purchasedAt: p.purchasedAt,
                primaryCategoryId: p.primaryCategoryId,
                conciseNote: p.conciseNote,
                parts: p.parts,
                updatedAt: now,
              });
              parsedCount++;
            }
          } catch (err) {
            if (err instanceof ParserTransientError) {
              log(`Parser retryable error: ${err.message}`, "error");
              // Save the error message on the note so tapping it shows why it's retrying,
              // while keeping status raw_pending_parse so it retries automatically.
              await repo.save({
                ...note,
                parseError: `Retrying parse: ${err.message}`,
                updatedAt: now,
              });
              continue;
            }
            throw err;
          }
        }

        // Phase 1.5: Reconcile claims matched while pending before Phase 2 matching
        // so disappeared pending transactions immediately re-match on the same sync.
        if (!dryRun) {
          const matchedForCheck = await repo.listByStatuses([
            "matched",
            "matched_tie",
          ]);
          for (const matchedNote of matchedForCheck) {
            if (matchedNote.claim?.matchedPending !== true) {
              continue;
            }
            try {
              await reconcileClaim(matchedNote, now, categoryNameById);
            } catch (err) {
              log(
                `Failed to reconcile pending claim for "${matchedNote.store ?? matchedNote.rawText}": ${err instanceof Error ? err.message : String(err)}`,
                "warn"
              );
            }
          }
        }

        // Phase 2: Match parsed notes
        const pendingMatch = await repo.listByStatuses(["parsed_pending_match"]);
        if (pendingMatch.length > 0) {
          const { startDate, endDate } = computeFetchDateBounds(pendingMatch);
          const [transactions, excludedAccountIds] = await Promise.all([
            monarch.getTransactions({
              startDate,
              endDate,
            }),
            options.getExcludedAccountIds
              ? options.getExcludedAccountIds()
              : Promise.resolve([]),
          ]);
          const excludedAccountSet = new Set(excludedAccountIds);
          log(
            `Matching ${pendingMatch.length} note(s) against ${transactions.length} Monarch txn(s) (${startDate}..${endDate}${excludedAccountIds.length > 0 ? `, ${excludedAccountIds.length} account(s) excluded` : ""}).`
          );

          let personTagId: string | null = null;
          const claimedIds = new Set<string>();

          for (const note of pendingMatch) {
            if (!note.store || !note.primaryCategoryId) {
              continue;
            }
            const noteIsSplit = isSplitParts(note.parts);
            const anchorDate = note.purchasedAt ?? note.capturedAt;
            const availableTxns = transactions.filter(
              (t) =>
                !claimedIds.has(t.id) &&
                (!t.accountId || !excludedAccountSet.has(t.accountId))
            );
            const match = matchNote(
              {
                store: note.store,
                approximateAmount: note.approximateAmount,
                anchorDate,
                excludedTransactionIds: note.excludedTransactionIds,
                excludedAccountIds,
                requirePosted: noteIsSplit,
              },
              availableTxns
            );

            if (match.status === "no_match") {
              const hint = describeClosestUnmatched(note, availableTxns);
              log(
                `No match yet for "${note.store}" (${note.approximateAmount !== null ? `~$${note.approximateAmount}` : "no amount"})${hint ? ` — ${hint}` : "."}`
              );
              if (!dryRun && isPastMatchWindow(anchorDate, now)) {
                await repo.save({
                  ...note,
                  status: "never_matched",
                  updatedAt: now,
                });
                neverMatchedCount++;
              }
              continue;
            }

            const candidate =
              match.status === "matched" ? match.transaction : match.bestGuess;
            const isTie = match.status === "tie";

            if (dryRun) {
              plannedWrites.push({
                noteId: note.id,
                transactionId: candidate.id,
                categoryId: note.primaryCategoryId,
                appendedNote: combineNotes(
                  candidate.notes,
                  note.conciseNote ?? note.rawText
                ),
                tagName,
                isTie,
              });
              claimedIds.add(candidate.id);
              continue;
            }

            // Re-fetch right before claiming to prevent two-phone races (Q7).
            const fresh = await monarch.getTransaction(candidate.id);
            if (
              !fresh ||
              hasPersonNoteTag(fresh) ||
              fresh.isSplitTransaction ||
              fresh.hasSplitTransactions ||
              (noteIsSplit && fresh.pending)
            ) {
              log(
                `Skipped "${candidate.merchantName}" on re-fetch (tagged=${fresh ? hasPersonNoteTag(fresh) : "missing"}, split=${fresh?.isSplitTransaction || fresh?.hasSplitTransactions || false}, pending=${fresh?.pending ?? false}).`,
                "warn"
              );
              continue;
            }

            if (!personTagId) {
              personTagId = await ensurePersonTag(tagName);
            }

            if (!isTie && noteIsSplit) {
              const plan = computeSplitPlan({
                parts: note.parts,
                actualAmount: fresh.amount,
                approximateTotal: note.approximateAmount,
              });
              if (!plan.ok) {
                log(
                  `Split plan needs review for "${note.store}": ${plan.reason}`,
                  "warn"
                );
                await repo.save({
                  ...note,
                  status: "needs_review",
                  parseError: plan.reason,
                  updatedAt: now,
                });
                continue;
              }

              await claimSplitTransaction(
                note,
                fresh,
                plan.splits,
                personTagId,
                now,
                { categoryNameById }
              );
              claimedIds.add(fresh.id);
              log(
                `Split-matched "${note.store}" -> "${fresh.merchantName}" ($${Math.abs(fresh.amount).toFixed(2)}, ${plan.splits.length} splits).`
              );
              matchedCount++;
              continue;
            }

            await claimTransaction(note, fresh, personTagId, now, {
              needsReviewOverride: isTie ? true : undefined,
              tieCandidateIds:
                match.status === "tie"
                  ? match.candidates.map((c) => c.id)
                  : [],
              categoryNameById,
            });
            claimedIds.add(fresh.id);
            log(
              `${isTie ? "Tie-matched" : "Matched"} "${note.store}" -> "${fresh.merchantName}" ($${Math.abs(fresh.amount).toFixed(2)}, ${fresh.date}).`
            );

            if (isTie) {
              tieCount++;
            } else {
              matchedCount++;
            }
          }
        }

        if (!dryRun) {
          // Phase 3: Backfill matched Monarch display details for legacy claims
          const matchedNotes = await repo.listByStatuses([
            "matched",
            "matched_tie",
          ]);
          for (const matchedNote of matchedNotes) {
            if (
              !matchedNote.claim ||
              matchedNote.claim.matchedAmount !== undefined
            ) {
              continue;
            }
            try {
              const fresh = await monarch.getTransaction(
                matchedNote.claim.monarchTransactionId
              );
              if (fresh) {
                await repo.save({
                  ...matchedNote,
                  claim: applyFreshTransactionToClaim(
                    matchedNote.claim,
                    fresh,
                    categoryNameById
                  ),
                });
              }
            } catch {
              // Skip individual backfill failures so sync still completes cleanly.
            }
          }

          await repo.setSyncMetadata({
            lastSyncSucceededAt: now,
            lastSyncError: null,
          });
        }

        return {
          ok: true,
          parsedCount,
          matchedCount,
          tieCount,
          neverMatchedCount,
          plannedWrites,
          error: null,
          isAuthError: false,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Monarch sync failed";
        const isAuthError = err instanceof MonarchSessionExpiredError;
        const prevMeta = await repo.getSyncMetadata();
        if (!dryRun) {
          await repo.setSyncMetadata({
            lastSyncSucceededAt: prevMeta.lastSyncSucceededAt,
            lastSyncError: message,
          });
        }
        return {
          ok: false,
          parsedCount,
          matchedCount,
          tieCount,
          neverMatchedCount,
          plannedWrites,
          error: message,
          isAuthError,
        };
      }
    },

    async editNote(
      noteId: string,
      updates: EditNoteUpdates,
      now = new Date().toISOString()
    ): Promise<PurchaseNote> {
      const existing = await repo.getById(noteId);
      if (!existing) {
        throw new Error(`Note not found: ${noteId}`);
      }

      const nextStore = updates.store ?? existing.store;
      const nextAmount =
        updates.approximateAmount !== undefined
          ? updates.approximateAmount
          : existing.approximateAmount;
      const nextPurchasedAt = updates.purchasedAt ?? existing.purchasedAt;
      const nextParts = updates.parts ?? existing.parts;
      const nextCategoryId =
        updates.primaryCategoryId ??
        (updates.parts
          ? (selectPrimaryPart(nextParts, nextAmount)?.categoryId ?? null)
          : existing.primaryCategoryId);
      const nextConciseNote = updates.conciseNote ?? existing.conciseNote;

      let nextStatus = existing.status;
      let nextParseError = existing.parseError;
      if (existing.status === "needs_review" && nextStore && nextCategoryId) {
        nextStatus = "parsed_pending_match";
        nextParseError = null;
      }

      const candidateNote: PurchaseNote = {
        ...existing,
        store: nextStore,
        approximateAmount: nextAmount,
        purchasedAt: nextPurchasedAt,
        primaryCategoryId: nextCategoryId,
        conciseNote: nextConciseNote,
        parts: nextParts,
        status: nextStatus,
        parseError: nextParseError,
        updatedAt: now,
      };

      let nextClaim = existing.claim;
      if (existing.claim) {
        const wasSplit = Boolean(
          existing.claim.appliedSplits &&
            existing.claim.appliedSplits.length > 0
        );
        const willBeSplit = isSplitParts(nextParts);

        if (willBeSplit && existing.status !== "matched_tie") {
          const freshParent = await monarch.getTransaction(
            existing.claim.monarchTransactionId
          );
          const isPendingNow = freshParent
            ? freshParent.pending
            : Boolean(existing.claim.matchedPending);
          if (isPendingNow) {
            throw new Error(
              "Wait for this transaction to post before splitting it in Monarch."
            );
          }
          const actualAmount =
            freshParent?.amount ?? existing.claim.matchedAmount;
          if (actualAmount === undefined) {
            throw new Error(
              "Could not determine the matched transaction amount to split."
            );
          }
          const plan = computeSplitPlan({
            parts: nextParts,
            actualAmount,
            approximateTotal: nextAmount,
          });
          if (!plan.ok) {
            throw new Error(plan.reason);
          }

          const cats = await monarch.getCategories().catch(() => []);
          const categoryNameById = new Map(cats.map((c) => [c.id, c.name]));
          const parentForSplit: MonarchTransaction = freshParent ?? {
            id: existing.claim.monarchTransactionId,
            date: existing.claim.matchedDate ?? now.slice(0, 10),
            amount: actualAmount,
            pending: false,
            merchantName:
              existing.claim.matchedMerchantName ?? nextStore ?? "Purchase",
            categoryId: existing.claim.originalCategoryId,
            notes: existing.claim.originalNote,
            tags: [],
            needsReview: false,
          };
          const appliedSplits = await applySplitPlanToParent(
            candidateNote,
            parentForSplit,
            existing.claim,
            plan.splits,
            existing.claim.appliedTagId,
            categoryNameById,
            !wasSplit
          );
          nextClaim = {
            ...(freshParent
              ? applyFreshTransactionToClaim(
                  existing.claim,
                  freshParent,
                  categoryNameById
                )
              : existing.claim),
            appliedNote: nextConciseNote ?? existing.rawText,
            appliedSplits,
          };
        } else {
          if (wasSplit) {
            await monarch.splitTransaction(
              existing.claim.monarchTransactionId,
              []
            );
          }
          const appliedNote = nextConciseNote ?? existing.rawText;
          const combinedNote = combineNotes(
            existing.claim.originalNote,
            appliedNote
          );
          const nextTagIds = wasSplit
            ? Array.from(
                new Set([
                  ...existing.claim.originalTagIds,
                  existing.claim.appliedTagId,
                ])
              )
            : undefined;
          const updatedTxn = await monarch.updateTransaction(
            existing.claim.monarchTransactionId,
            {
              categoryId: nextCategoryId,
              notes: combinedNote,
              ...(nextTagIds !== undefined ? { tagIds: nextTagIds } : {}),
            }
          );
          let categoryNameById: Map<string, string> | undefined;
          if (nextCategoryId && nextCategoryId !== existing.primaryCategoryId) {
            const cats = await monarch.getCategories().catch(() => []);
            categoryNameById = new Map(cats.map((c) => [c.id, c.name]));
          }
          const effectiveCategoryId = nextCategoryId ?? updatedTxn.categoryId;
          const effectiveCategoryName =
            (effectiveCategoryId
              ? categoryNameById?.get(effectiveCategoryId)
              : null) ??
            (updatedTxn.categoryId === effectiveCategoryId
              ? (updatedTxn.categoryName ?? null)
              : null);
          const refreshedClaim = applyFreshTransactionToClaim(
            existing.claim,
            {
              ...updatedTxn,
              categoryId: effectiveCategoryId,
              categoryName: effectiveCategoryName,
            },
            categoryNameById
          );
          delete refreshedClaim.appliedSplits;
          nextClaim = {
            ...refreshedClaim,
            appliedNote,
          };
        }
      }

      const updated: PurchaseNote = {
        ...candidateNote,
        claim: nextClaim,
      };
      await repo.save(updated);
      return updated;
    },

    async confirmTie(
      noteId: string,
      now = new Date().toISOString()
    ): Promise<PurchaseNote> {
      const existing = await repo.getById(noteId);
      if (!existing || !existing.claim) {
        throw new Error(`Matched note not found: ${noteId}`);
      }

      const needsSplitExecution =
        isSplitParts(existing.parts) &&
        (!existing.claim.appliedSplits ||
          existing.claim.appliedSplits.length === 0);

      if (needsSplitExecution) {
        const fresh = await monarch.getTransaction(
          existing.claim.monarchTransactionId
        );
        if (!fresh) {
          throw new Error(
            `Monarch transaction not found: ${existing.claim.monarchTransactionId}`
          );
        }
        if (fresh.pending) {
          throw new Error(
            "Wait for this transaction to post before confirming a split."
          );
        }
        if (fresh.isSplitTransaction || fresh.hasSplitTransactions) {
          throw new Error(
            "This transaction is already split in Monarch."
          );
        }
        const plan = computeSplitPlan({
          parts: existing.parts,
          actualAmount: fresh.amount,
          approximateTotal: existing.approximateAmount,
        });
        if (!plan.ok) {
          throw new Error(plan.reason);
        }

        const categories = await monarch.getCategories().catch(() => []);
        const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
        const appliedSplits = await applySplitPlanToParent(
          existing,
          fresh,
          existing.claim,
          plan.splits,
          existing.claim.appliedTagId,
          categoryNameById
        );

        const updated: PurchaseNote = {
          ...existing,
          status: "matched",
          parseError: null,
          tieCandidateIds: [],
          claim: {
            ...applyFreshTransactionToClaim(
              existing.claim,
              fresh,
              categoryNameById
            ),
            appliedSplits,
          },
          updatedAt: now,
        };
        await repo.save(updated);
        return updated;
      }

      await monarch.updateTransaction(existing.claim.monarchTransactionId, {
        needsReview: false,
      });

      const updated: PurchaseNote = {
        ...existing,
        status: "matched",
        tieCandidateIds: [],
        updatedAt: now,
      };
      await repo.save(updated);
      return updated;
    },

    async linkTransaction(
      noteId: string,
      transactionId: string,
      now = new Date().toISOString()
    ): Promise<PurchaseNote> {
      const existing = await repo.getById(noteId);
      if (!existing) {
        throw new Error(`Note not found: ${noteId}`);
      }

      if (existing.claim?.monarchTransactionId === transactionId) {
        return this.confirmTie(noteId, now);
      }

      const target = await monarch.getTransaction(transactionId);
      if (!target) {
        throw new Error(`Monarch transaction not found: ${transactionId}`);
      }

      const noteIsSplit = isSplitParts(existing.parts);
      let plannedSplits: PlannedSplitLine[] | null = null;
      if (noteIsSplit) {
        if (target.pending) {
          throw new Error(
            "Split notes can only be linked to posted transactions. Wait for this charge to post first."
          );
        }
        if (target.isSplitTransaction || target.hasSplitTransactions) {
          throw new Error(
            "This transaction is already part of a split in Monarch."
          );
        }
        const plan = computeSplitPlan({
          parts: existing.parts,
          actualAmount: target.amount,
          approximateTotal: existing.approximateAmount,
        });
        if (!plan.ok) {
          throw new Error(plan.reason);
        }
        plannedSplits = plan.splits;
      }

      if (existing.claim) {
        await revertClaim(existing.claim);
      }

      const [tagName, categories] = await Promise.all([
        resolvePersonTagName(),
        monarch.getCategories(),
      ]);
      const tagId = await ensurePersonTag(tagName);
      const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
      const nextExcluded = existing.excludedTransactionIds.filter(
        (id) => id !== transactionId
      );

      if (plannedSplits) {
        return claimSplitTransaction(
          existing,
          target,
          plannedSplits,
          tagId,
          now,
          {
            categoryNameById,
            excludedTransactionIds: nextExcluded,
          }
        );
      }

      return claimTransaction(existing, target, tagId, now, {
        needsReviewOverride: false,
        tieCandidateIds: [],
        categoryNameById,
        excludedTransactionIds: nextExcluded,
      });
    },

    async unlinkTransaction(
      noteId: string,
      now = new Date().toISOString()
    ): Promise<PurchaseNote> {
      const existing = await repo.getById(noteId);
      if (!existing || !existing.claim) {
        throw new Error(`Matched note not found: ${noteId}`);
      }

      const rejectedId = existing.claim.monarchTransactionId;
      await revertClaim(existing.claim);

      const nextExcluded = Array.from(
        new Set([...existing.excludedTransactionIds, rejectedId])
      );
      const updated: PurchaseNote = {
        ...existing,
        status: "parsed_pending_match",
        claim: null,
        tieCandidateIds: [],
        excludedTransactionIds: nextExcluded,
        updatedAt: now,
      };
      await repo.save(updated);
      log(
        `Unlinked "${existing.store ?? existing.rawText}" from Monarch txn ${rejectedId} and added to exclusion list.`
      );
      return updated;
    },

    async refreshMatchedNote(
      noteId: string,
      now = new Date().toISOString()
    ): Promise<PurchaseNote> {
      const existing = await repo.getById(noteId);
      if (!existing || !existing.claim) {
        throw new Error(`Matched note not found: ${noteId}`);
      }

      const fresh = await monarch.getTransaction(
        existing.claim.monarchTransactionId
      );
      if (!fresh) {
        return existing;
      }

      // Re-read before saving so an in-flight delete/unlink/switch is never overwritten.
      const latest = await repo.getById(noteId);
      if (
        !latest ||
        latest.claim?.monarchTransactionId !==
          existing.claim.monarchTransactionId
      ) {
        return latest ?? existing;
      }

      const nextClaim = applyFreshTransactionToClaim(latest.claim, fresh);
      const hasAppliedSplits = Boolean(
        latest.claim.appliedSplits && latest.claim.appliedSplits.length > 0
      );
      const updated: PurchaseNote = {
        ...latest,
        primaryCategoryId: hasAppliedSplits
          ? latest.primaryCategoryId
          : fresh.categoryId,
        claim: nextClaim,
        updatedAt: now,
      };
      await repo.save(updated);
      return updated;
    },

    async deleteNote(noteId: string): Promise<void> {
      const existing = await repo.getById(noteId);
      if (!existing) {
        return;
      }
      if (existing.claim) {
        await revertClaim(existing.claim);
      }
      await repo.delete(noteId);
    },
  };
}

function pairCreatedSplits(
  createdChildren: ReadonlyArray<MonarchSplitTransaction>,
  plannedSplits: ReadonlyArray<PlannedSplitLine>
): Array<{ child: MonarchSplitTransaction; planned: PlannedSplitLine }> {
  const remainingPlanned = plannedSplits.map((planned, idx) => ({
    planned,
    idx,
    used: false,
  }));

  return createdChildren.map((child, idx) => {
    const childCents = Math.round(child.amount * 100);
    const exactMatch = remainingPlanned.find(
      (entry) =>
        !entry.used &&
        entry.planned.categoryId === child.categoryId &&
        Math.round(entry.planned.amount * 100) === childCents
    );
    if (exactMatch) {
      exactMatch.used = true;
      return { child, planned: exactMatch.planned };
    }
    const fallback =
      remainingPlanned.find((entry) => !entry.used) ??
      remainingPlanned[idx] ??
      remainingPlanned[0]!;
    fallback.used = true;
    return { child, planned: fallback.planned };
  });
}

function applyFreshTransactionToClaim(
  claim: PreClaimSnapshot,
  txn: MonarchTransaction,
  categoryNameById?: Map<string, string>
): PreClaimSnapshot {
  const categoryId = txn.categoryId;
  const categoryName = categoryId
    ? (categoryNameById?.get(categoryId) ?? txn.categoryName ?? null)
    : null;

  return {
    ...claim,
    matchedMerchantName: txn.merchantName || claim.matchedMerchantName,
    matchedAccountName: txn.accountName ?? null,
    matchedAmount: txn.amount,
    matchedDate: txn.date,
    matchedCategoryId: categoryId,
    matchedCategoryName: categoryName,
    matchedPending: txn.pending,
  };
}

function combineNotes(originalNote: string, appliedNote: string): string {
  const base = originalNote.trim();
  const addition = appliedNote.trim();
  if (!base) {
    return addition;
  }
  if (!addition) {
    return base;
  }
  return `${base}\n${addition}`;
}

function computeFetchDateBounds(notes: PurchaseNote[]): {
  startDate: string;
  endDate: string;
} {
  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;

  for (const note of notes) {
    const anchor = (note.purchasedAt ?? note.capturedAt).slice(0, 10);
    const [y, m, d] = anchor.split("-").map(Number);
    const ms = Date.UTC(y!, m! - 1, d!);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const startDate = new Date(minMs - MATCH_WINDOW_DAYS_BACK * dayMs)
    .toISOString()
    .slice(0, 10);
  const endDate = new Date(maxMs + MATCH_WINDOW_DAYS_FORWARD * dayMs)
    .toISOString()
    .slice(0, 10);

  return { startDate, endDate };
}

function describeClosestUnmatched(
  note: PurchaseNote,
  transactions: MonarchTransaction[]
): string | null {
  if (!note.store || transactions.length === 0) {
    return null;
  }

  let best: {
    txn: MonarchTransaction;
    storeScore: number;
    amountDiff: number | null;
  } | null = null;

  for (const txn of transactions) {
    const storeScore = merchantSimilarity(note.store, txn.merchantName);
    const amountDiff =
      note.approximateAmount !== null
        ? Math.abs(Math.abs(txn.amount) - note.approximateAmount)
        : null;
    const isCloser =
      !best ||
      storeScore > best.storeScore ||
      (storeScore === best.storeScore &&
        amountDiff !== null &&
        (best.amountDiff === null || amountDiff < best.amountDiff));
    if (isCloser) {
      best = { txn, storeScore, amountDiff };
    }
  }

  if (!best) {
    return null;
  }

  const excluded = new Set(note.excludedTransactionIds ?? []);
  const reasons: string[] = [];
  if (excluded.has(best.txn.id)) reasons.push("excluded");
  if (best.txn.pending) reasons.push("pending");
  if (best.txn.amount >= 0) reasons.push("not expense");
  if (hasPersonNoteTag(best.txn)) reasons.push("already tagged");
  reasons.push(`storeScore=${best.storeScore.toFixed(2)}`);

  return `closest "${best.txn.merchantName}" ($${Math.abs(best.txn.amount).toFixed(2)}, ${best.txn.date}, ${reasons.join(", ")})`;
}
