import { describe, expect, it } from "vitest";
import { createNodeSqliteExecutor } from "../../storage/nodeSqliteExecutor.ts";
import { createNoteRepository } from "../../storage/noteRepository.ts";
import { DEFAULT_MOTIVATION_SETTINGS } from "../clearMonth.ts";
import {
  buildWidgetSnapshot,
  createMotivationStore,
  refreshMotivationFromMonarch,
} from "../motivationStore.ts";
import type { WidgetSnapshot } from "../types.ts";

describe("MotivationStore (SQLite) & WidgetSnapshot", () => {
  it("persists settings, dismissed banners, recap dismissals, and cached Clear Month snapshot", async () => {
    const sql = createNodeSqliteExecutor(":memory:");
    const store = createMotivationStore(sql);
    await store.init();

    expect(await store.getSettings()).toEqual(DEFAULT_MOTIVATION_SETTINGS);

    await store.saveSettings({
      ...DEFAULT_MOTIVATION_SETTINGS,
      showWeeklyRun: false,
      clearMonthTargetPercent: 75,
      minEligibleAmount: 10,
      excludedMerchants: ["Netflix"],
    });
    expect(await store.getSettings()).toMatchObject({
      showWeeklyRun: false,
      clearMonthTargetPercent: 75,
      minEligibleAmount: 10,
      excludedMerchants: ["Netflix"],
    });

    await store.dismissBanner("first_capture");
    await store.dismissBanner("first_capture"); // idempotent
    await Promise.all([
      store.dismissBanner("ring_closed:2026-12"),
      store.dismissBanner("pass_used:2026-11-30"),
    ]);
    expect(await store.getDismissedBannerIds()).toEqual([
      "first_capture",
      "ring_closed:2026-12",
      "pass_used:2026-11-30",
    ]);

    expect(await store.getLastDismissedRecapMonth()).toBeNull();
    await store.dismissRecapMonth("2026-11");
    expect(await store.getLastDismissedRecapMonth()).toBe("2026-11");

    await store.saveCachedClearMonth({
      monthKey: "2026-12",
      monthLabel: "December",
      eligibleCount: 10,
      notedCount: 8,
      mysteryChargesSolved: 3,
      percent: 80,
      targetPercent: 80,
      isRingClosed: true,
      hidePercent: false,
      asOfIso: "2026-12-07T15:00:00Z",
    });
    const cached = await store.getCachedClearMonth();
    expect(cached?.percent).toBe(80);
    expect(cached?.isRingClosed).toBe(true);
  });

  it("builds a WidgetSnapshot with last matched line and respects showWeeklyRun kill switch", async () => {
    const sql = createNodeSqliteExecutor(":memory:");
    const repo = createNoteRepository(sql);
    await repo.init();
    const note = await repo.createRawNote({
      id: "n-matched",
      rawText: "Target $49.82 kids shoes",
      capturedAt: "2026-12-07T10:00:00Z",
    });
    const matched = {
      ...note,
      status: "matched" as const,
      store: "Target",
      claim: {
        monarchTransactionId: "txn-1",
        originalCategoryId: null,
        originalNote: "",
        originalNeedsReview: false,
        originalTagIds: [],
        appliedNote: "Kids shoes",
        appliedTagId: "tag-1",
        claimedAt: "2026-12-07T10:05:00Z",
        matchedMerchantName: "TARGET T-0891",
        matchedAccountName: "Chase Sapphire",
        matchedAmount: -49.82,
        matchedDate: "2026-12-07",
        matchedCategoryId: "cat-1",
        matchedCategoryName: "Kids Clothing",
        matchedPending: false,
      },
    };
    await repo.save(matched);

    const all = await repo.listAll();
    expect(all).toHaveLength(1);

    const snapshot = buildWidgetSnapshot({
      nowIso: "2026-12-07T12:00:00Z",
      settings: DEFAULT_MOTIVATION_SETTINGS,
      weeksState: {
        currentRun: 6,
        bestRun: 11,
        currentWeekKey: "2026-12-07",
        currentWeekNoted: true,
        passAvailableThisMonth: true,
        passesUsedThisMonth: 0,
        lastPassUsedWeekKey: null,
        lastFreshRunWeekKey: null,
      },
      clearMonth: {
        monthKey: "2026-12",
        monthLabel: "December",
        eligibleCount: 10,
        notedCount: 7,
        mysteryChargesSolved: 2,
        percent: 70,
        targetPercent: 80,
        isRingClosed: false,
        hidePercent: false,
        asOfIso: "2026-12-07T12:00:00Z",
      },
      notes: all,
    });

    expect(snapshot.showWeeklyRun).toBe(true);
    expect(snapshot.currentRun).toBe(6);
    expect(snapshot.clearMonthPercent).toBe(70);
    expect(snapshot.lastMatchLine).toBe("Target · $49.82 · matched ✓");
  });

  it("refreshes Clear Month, generates previous-month recap, and pushes WidgetSnapshot; falls back on outage", async () => {
    const sql = createNodeSqliteExecutor(":memory:");
    const repo = createNoteRepository(sql);
    await repo.init();
    const store = createMotivationStore(sql);
    await store.init();

    await repo.createRawNote({
      id: "n-1",
      rawText: "Target $45 household",
      capturedAt: "2026-12-07T15:00:00Z",
    });

    const syncedSnapshots: WidgetSnapshot[] = [];
    const summary = await refreshMotivationFromMonarch({
      now: new Date(2026, 11, 7, 12, 0, 0),
      repo,
      motivationStore: store,
      syncWidgetSnapshot: async (snap) => {
        syncedSnapshots.push(snap);
      },
      monarch: {
        async getTransactions({ startDate }) {
          if (startDate === "2026-12-01") {
            return Array.from({ length: 5 }, (_, i) => ({
              id: `dec-${i}`,
              date: `2026-12-0${i + 1}`,
              amount: -25,
              merchantName: i === 0 ? "TARGET" : "Trader Joe's",
              notes: "",
              categoryId: "cat-1",
              categoryName: "Shopping",
              categoryGroupName: "Shopping",
              categoryGroupType: "expense",
              isRecurring: false,
              pending: false,
              needsReview: false,
              tags:
                i < 4 ? [{ id: "t1", name: "Robin's note", color: null }] : [],
            }));
          }
          // Previous month (November 2026)
          return [
            {
              id: "nov-1",
              date: "2026-11-18",
              amount: -64,
              merchantName: "TARGET",
              notes: "",
              categoryId: "cat-1",
              categoryName: "Shopping",
              categoryGroupName: "Shopping",
              categoryGroupType: "expense",
              isRecurring: false,
              pending: false,
              needsReview: false,
              tags: [{ id: "t1", name: "Joe's note", color: null }],
            },
          ];
        },
      },
    });

    expect(summary?.percent).toBe(80);
    expect(summary?.isRingClosed).toBe(true);
    expect(summary?.mysteryChargesSolved).toBe(1);

    const recap = await store.getCachedRecap();
    expect(recap?.monthKey).toBe("2026-11");
    expect(recap?.purchasesExplained).toBe(1);
    expect(recap?.mysteryChargesSolved).toBe(1);

    expect(syncedSnapshots).toHaveLength(1);
    expect(syncedSnapshots[0]?.clearMonthPercent).toBe(80);
    expect(syncedSnapshots[0]?.currentRun).toBe(1);

    // Outage keeps the cached Clear Month summary
    const fallbackSummary = await refreshMotivationFromMonarch({
      now: new Date(2026, 11, 8, 12, 0, 0),
      repo,
      motivationStore: store,
      monarch: {
        async getTransactions() {
          throw new Error("Monarch unavailable");
        },
      },
    });
    expect(fallbackSummary?.percent).toBe(80);
    expect(fallbackSummary?.monthKey).toBe("2026-12");
  });
});
