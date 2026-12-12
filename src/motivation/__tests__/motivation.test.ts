import { describe, expect, it } from "vitest";
import type { MonarchTransaction } from "../../monarch/types.ts";
import type { PurchaseNote } from "../../storage/types.ts";
import {
  buildMonthRecap,
  computeClearMonth,
  DEFAULT_MOTIVATION_SETTINGS,
  isEligibleForClearMonth,
  isMysteryMerchant,
} from "../clearMonth.ts";
import { computeThirtyDayMetrics } from "../metrics.ts";
import {
  buildActiveMotivationBanners,
  computeNotedWeeks,
  FORBIDDEN_GUILT_WORDS,
  getMondayWeekKey,
} from "../notedWeeks.ts";

function makeTxn(
  overrides: Partial<MonarchTransaction> = {}
): MonarchTransaction {
  return {
    id: "txn-1",
    date: "2026-12-05",
    amount: -42.5,
    pending: false,
    isRecurring: false,
    accountName: "Chase Sapphire",
    merchantName: "TARGET T-0891",
    categoryId: "cat-1",
    categoryName: "Kids Clothing",
    categoryGroupName: "Shopping",
    categoryGroupType: "expense",
    notes: "",
    tags: [],
    needsReview: false,
    ...overrides,
  };
}

function makeNote(overrides: Partial<PurchaseNote> = {}): PurchaseNote {
  return {
    id: "n-1",
    rawText: "Target $42 kids shoes",
    capturedAt: "2026-12-05T15:00:00Z",
    status: "matched",
    parseError: null,
    parserEngine: "gemini",
    store: "Target",
    approximateAmount: 42,
    purchasedAt: "2026-12-05",
    primaryCategoryId: "cat-1",
    conciseNote: "Kids shoes",
    parts: [],
    claim: null,
    excludedTransactionIds: [],
    tieCandidateIds: [],
    updatedAt: "2026-12-05T15:00:00Z",
    ...overrides,
  };
}

describe("Clear Month eligibility and ring computation", () => {
  it("accepts pending and posted expense outflows >= $5 and excludes refunds, recurring bills, transfers, <$5, and excluded merchants", () => {
    const settings = {
      ...DEFAULT_MOTIVATION_SETTINGS,
      excludedMerchants: ["Planet Fitness"],
    };

    expect(isEligibleForClearMonth(makeTxn({ pending: false }), settings)).toBe(
      true
    );
    expect(isEligibleForClearMonth(makeTxn({ pending: true }), settings)).toBe(
      true
    );
    expect(isEligibleForClearMonth(makeTxn({ amount: -4.99 }), settings)).toBe(
      false
    );
    expect(isEligibleForClearMonth(makeTxn({ amount: 25.0 }), settings)).toBe(
      false
    );
    expect(
      isEligibleForClearMonth(makeTxn({ isRecurring: true }), settings)
    ).toBe(false);
    expect(
      isEligibleForClearMonth(
        makeTxn({ categoryGroupType: "transfer", categoryGroupName: "Transfers" }),
        settings
      )
    ).toBe(false);
    expect(
      isEligibleForClearMonth(
        makeTxn({ categoryGroupName: "Bills & Utilities" }),
        settings
      )
    ).toBe(false);
    expect(
      isEligibleForClearMonth(
        makeTxn({ merchantName: "PLANET FITNESS #102" }),
        settings
      )
    ).toBe(false);
    expect(
      isEligibleForClearMonth(
        makeTxn({ merchantName: "AMZN MKTP US*1A2B" }),
        { ...settings, includeOnlineMerchants: false }
      )
    ).toBe(false);
  });

  it("hides percentage below 5 eligible charges, counts both spouses' tags, credits 7-day unmatched notes, and closes ring at 80%", () => {
    const earlyMonth = computeClearMonth({
      monthKey: "2026-12",
      nowIso: "2026-12-03T12:00:00Z",
      settings: DEFAULT_MOTIVATION_SETTINGS,
      transactions: [
        makeTxn({
          id: "t1",
          date: "2026-12-01",
          tags: [{ id: "tag-r", name: "Robin's note", color: null }],
        }),
        makeTxn({
          id: "t2",
          date: "2026-12-02",
          tags: [{ id: "tag-j", name: "Joe's note", color: null }],
        }),
        makeTxn({ id: "t3", date: "2026-12-03", tags: [] }),
      ],
      unmatchedNotes: [],
    });

    expect(earlyMonth.eligibleCount).toBe(3);
    expect(earlyMonth.notedCount).toBe(2);
    expect(earlyMonth.hidePercent).toBe(true);
    expect(earlyMonth.isRingClosed).toBe(false);

    const closedMonth = computeClearMonth({
      monthKey: "2026-12",
      nowIso: "2026-12-20T12:00:00Z",
      settings: DEFAULT_MOTIVATION_SETTINGS,
      transactions: [
        makeTxn({
          id: "t1",
          merchantName: "TARGET T-100",
          tags: [{ id: "tag-r", name: "Robin's note", color: null }],
        }),
        makeTxn({
          id: "t2",
          merchantName: "AMZN MKTP US*1A2B",
          tags: [{ id: "tag-j", name: "Joe's note", color: null }],
        }),
        makeTxn({
          id: "t3",
          merchantName: "LOCAL COFFEE",
          tags: [{ id: "tag-r", name: "Robin's note", color: null }],
        }),
        makeTxn({ id: "t4", merchantName: "SHELL GAS", tags: [] }),
        makeTxn({ id: "t5", merchantName: "COSTCO WHSE", tags: [] }),
      ],
      unmatchedNotes: [
        // 8 days old -> credits against one of the un-noted charges (4/5 = 80%) without inflating denominator
        makeNote({
          id: "unmatched-old",
          status: "never_matched",
          capturedAt: "2026-12-10T10:00:00Z",
        }),
      ],
    });

    expect(closedMonth.eligibleCount).toBe(5);
    expect(closedMonth.notedCount).toBe(4);
    expect(closedMonth.percent).toBe(80);
    expect(closedMonth.hidePercent).toBe(false);
    expect(closedMonth.isRingClosed).toBe(true);
    expect(closedMonth.mysteryChargesSolved).toBe(2); // Target + Amazon
    expect(isMysteryMerchant("WM SUPERCENTER #4321")).toBe(true);
    expect(isMysteryMerchant("SHELL OIL")).toBe(false);

    const recap = buildMonthRecap(closedMonth);
    expect(recap.message).toBe(
      "December: 4 purchases explained, 2 mystery charges solved. The ring resets today."
    );
  });

  it("credits 7-day unmatched notes against un-noted Monarch charges without double-counting the denominator", () => {
    const tenTxns = Array.from({ length: 10 }, (_, idx) =>
      makeTxn({
        id: `t-${idx}`,
        date: `2026-12-${String(idx + 1).padStart(2, "0")}`,
        tags:
          idx < 7 ? [{ id: "tag-r", name: "Robin's note", color: null }] : [],
      })
    );
    const summary = computeClearMonth({
      monthKey: "2026-12",
      nowIso: "2026-12-20T12:00:00Z",
      transactions: tenTxns,
      unmatchedNotes: [
        makeNote({
          id: "u-1",
          status: "never_matched",
          capturedAt: "2026-12-08T12:00:00Z",
        }),
      ],
    });

    expect(summary.eligibleCount).toBe(10);
    expect(summary.notedCount).toBe(8);
    expect(summary.percent).toBe(80);
    expect(summary.isRingClosed).toBe(true);
  });
});

describe("Noted Weeks weekly run, pass, late repair, and guilt-free copy", () => {
  it("computes Monday-Sunday week keys and increments immediately on first capture of the week", () => {
    expect(getMondayWeekKey("2026-12-06")).toBe("2026-11-30"); // Sunday -> prior Monday
    expect(getMondayWeekKey("2026-12-07")).toBe("2026-12-07"); // Monday -> same Monday

    const state = computeNotedWeeks(
      [
        makeNote({ id: "w1", capturedAt: "2026-11-25T10:00:00Z", purchasedAt: "2026-11-25" }), // week 2026-11-23
        makeNote({ id: "w2", capturedAt: "2026-12-02T10:00:00Z", purchasedAt: "2026-12-02" }), // week 2026-11-30
        makeNote({ id: "w3", capturedAt: "2026-12-07T10:00:00Z", purchasedAt: "2026-12-07" }), // week 2026-12-07
      ],
      "2026-12-07T12:00:00Z"
    );

    expect(state.currentRun).toBe(3);
    expect(state.bestRun).toBe(3);
    expect(state.currentWeekNoted).toBe(true);
    expect(state.passAvailableThisMonth).toBe(true);
  });

  it("auto-applies 1 monthly pass for a quiet week, rests gently when no pass remains, and repairs via a backdated note within 3 days", () => {
    // Week 1 (Nov 2): noted
    // Week 2 (Nov 9): quiet -> uses November's pass (still 1 week running)
    // Week 3 (Nov 16): noted (2 weeks running)
    // Week 4 (Nov 23): quiet -> November pass already spent -> rests (best=2, current=0)
    // Week 5 (Nov 30): noted (fresh run: 1, best stays 2)
    const rested = computeNotedWeeks(
      [
        makeNote({ id: "a", capturedAt: "2026-11-04T12:00:00Z", purchasedAt: "2026-11-04" }),
        makeNote({ id: "b", capturedAt: "2026-11-18T12:00:00Z", purchasedAt: "2026-11-18" }),
        makeNote({ id: "c", capturedAt: "2026-12-02T12:00:00Z", purchasedAt: "2026-12-02" }),
      ],
      "2026-12-02T14:00:00Z"
    );

    expect(rested.lastPassUsedWeekKey).toBeNull();
    expect(rested.lastFreshRunWeekKey).toBe("2026-11-23");
    expect(rested.currentRun).toBe(1);
    expect(rested.bestRun).toBe(2);
    expect(rested.passAvailableThisMonth).toBe(true); // Dec pass is fresh!

    // Ensure pass_used and fresh_run never contradict each other after a reset
    const resetBanners = buildActiveMotivationBanners({
      totalNotesCount: 3,
      weeksState: rested,
      clearMonth: null,
      showWeeklyRun: true,
      dismissedBannerIds: [],
    });
    expect(resetBanners.map((b) => b.kind)).toEqual(["fresh_run"]);
    expect(resetBanners[0]?.message).not.toContain("Still 0");

    // Late repair: on Tuesday Dec 1 (within 3 days of Sunday Nov 29), logging a note with purchasedAt Nov 28 repairs week Nov 23!
    const repaired = computeNotedWeeks(
      [
        makeNote({ id: "a", capturedAt: "2026-11-04T12:00:00Z", purchasedAt: "2026-11-04" }),
        makeNote({ id: "b", capturedAt: "2026-11-18T12:00:00Z", purchasedAt: "2026-11-18" }),
        makeNote({ id: "c", capturedAt: "2026-12-01T12:00:00Z", purchasedAt: "2026-11-28" }),
      ],
      "2026-12-02T14:00:00Z"
    );

    expect(repaired.currentRun).toBe(4); // Nov 2 + Nov 16 + repaired Nov 23 + captured Nov 30
    expect(repaired.bestRun).toBe(4);
    expect(repaired.lastFreshRunWeekKey).toBeNull();
  });

  it("uses local timezone calendar dates so US Sunday-evening captures stay in the Sunday week", () => {
    // 2026-12-07T02:30:00Z is Sunday 2026-12-06 8:30pm in America/Chicago (week of 2026-11-30)
    const state = computeNotedWeeks(
      [
        makeNote({
          id: "sun-eve",
          capturedAt: "2026-12-07T02:30:00Z",
          purchasedAt: null,
        }),
      ],
      "2026-12-07T03:00:00Z",
      "America/Chicago"
    );
    expect(state.currentWeekKey).toBe("2026-11-30");
    expect(state.currentWeekNoted).toBe(true);
    expect(state.currentRun).toBe(1);
  });

  it("never includes forbidden guilt words in any generated banner copy", () => {
    const banners = buildActiveMotivationBanners({
      totalNotesCount: 1,
      weeksState: {
        currentRun: 6,
        bestRun: 11,
        currentWeekKey: "2026-12-07",
        currentWeekNoted: true,
        passAvailableThisMonth: false,
        passesUsedThisMonth: 1,
        lastPassUsedWeekKey: "2026-11-30",
        lastFreshRunWeekKey: "2026-11-16",
      },
      clearMonth: {
        monthKey: "2026-12",
        monthLabel: "December",
        eligibleCount: 10,
        notedCount: 8,
        mysteryChargesSolved: 3,
        percent: 80,
        targetPercent: 80,
        isRingClosed: true,
        hidePercent: false,
        asOfIso: "2026-12-07T12:00:00Z",
      },
      showWeeklyRun: true,
      dismissedBannerIds: [],
    });

    expect(banners.length).toBeGreaterThan(0);
    for (const banner of banners) {
      const lower = banner.message.toLowerCase();
      for (const word of FORBIDDEN_GUILT_WORDS) {
        expect(lower).not.toContain(word);
      }
    }
  });
});

describe("30-day evaluation metrics", () => {
  it("computes household coverage delta, weekly note trend, active weeks, and same-day capture rate", () => {
    const metrics = computeThirtyDayMetrics({
      nowIso: "2026-12-28T12:00:00Z",
      settings: DEFAULT_MOTIVATION_SETTINGS,
      currentMonthTransactions: [
        makeTxn({ id: "c1", date: "2026-12-05", tags: [{ id: "t", name: "Robin's note", color: null }] }),
        makeTxn({ id: "c2", date: "2026-12-12", tags: [{ id: "t", name: "Joe's note", color: null }] }),
        makeTxn({ id: "c3", date: "2026-12-19", tags: [{ id: "t", name: "Robin's note", color: null }] }),
        makeTxn({ id: "c4", date: "2026-12-26", tags: [] }),
      ],
      previousMonthTransactions: [
        makeTxn({ id: "p1", date: "2026-11-05", tags: [{ id: "t", name: "Joe's note", color: null }] }),
        makeTxn({ id: "p2", date: "2026-11-12", tags: [] }),
      ],
      localNotes: [
        makeNote({
          id: "n1",
          capturedAt: "2026-12-05T15:00:00Z",
          claim: {
            monarchTransactionId: "c1",
            originalCategoryId: null,
            originalNote: "",
            originalNeedsReview: false,
            originalTagIds: [],
            appliedNote: "",
            appliedTagId: "t",
            claimedAt: "2026-12-05T15:01:00Z",
            matchedDate: "2026-12-05",
          },
        }),
        makeNote({
          id: "n2",
          capturedAt: "2026-12-20T15:00:00Z",
          claim: {
            monarchTransactionId: "c3",
            originalCategoryId: null,
            originalNote: "",
            originalNeedsReview: false,
            originalTagIds: [],
            appliedNote: "",
            appliedTagId: "t",
            claimedAt: "2026-12-20T15:01:00Z",
            matchedDate: "2026-12-19",
          },
        }),
      ],
    });

    expect(metrics.currentMonthCoveragePercent).toBe(75);
    expect(metrics.previousMonthCoveragePercent).toBe(50);
    expect(metrics.coverageDeltaPoints).toBe(25);
    expect(metrics.sameDayCaptureCount).toBe(1);
    expect(metrics.matchedNoteCount).toBe(2);
    expect(metrics.sameDayCapturePercent).toBe(50);
    expect(metrics.activeWeeksOutOf4).toBe(2);
  });

  it("handles month-end evening timestamps in local timezone for coverage and same-day capture rate", () => {
    // 2027-01-01T03:30:00Z is 2026-12-31 9:30pm CST (still December 2026 locally)
    const metrics = computeThirtyDayMetrics({
      nowIso: "2027-01-01T03:30:00Z",
      timeZone: "America/Chicago",
      currentMonthTransactions: [
        makeTxn({
          id: "c1",
          date: "2026-12-31",
          tags: [{ id: "t", name: "Robin's note", color: null }],
        }),
      ],
      previousMonthTransactions: [],
      localNotes: [
        makeNote({
          id: "n-eve",
          capturedAt: "2027-01-01T02:00:00Z", // 8pm CST on Dec 31
          claim: {
            monarchTransactionId: "c1",
            originalCategoryId: null,
            originalNote: "",
            originalNeedsReview: false,
            originalTagIds: [],
            appliedNote: "",
            appliedTagId: "t",
            claimedAt: "2027-01-01T02:01:00Z",
            matchedDate: "2026-12-31",
          },
        }),
      ],
    });

    expect(metrics.currentMonthCoveragePercent).toBe(100);
    expect(metrics.sameDayCaptureCount).toBe(1);
    expect(metrics.sameDayCapturePercent).toBe(100);
  });
});
