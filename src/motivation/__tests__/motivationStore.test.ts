import { describe, expect, it } from "vitest";
import { createNodeSqliteExecutor } from "../../storage/nodeSqliteExecutor.ts";
import { createNoteRepository } from "../../storage/noteRepository.ts";
import { DEFAULT_MOTIVATION_SETTINGS } from "../clearMonth.ts";
import {
  buildWidgetSnapshot,
  createMotivationStore,
} from "../motivationStore.ts";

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
    expect(await store.getDismissedBannerIds()).toEqual(["first_capture"]);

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
});
