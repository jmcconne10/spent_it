import type { MonarchTransaction } from "../monarch/types.ts";
import type { PurchaseNote } from "../storage/types.ts";
import {
  computeClearMonth,
  DEFAULT_MOTIVATION_SETTINGS,
  getPreviousMonthKey,
} from "./clearMonth.ts";
import { toLocalDateKey } from "./dateUtils.ts";
import { computeNotedWeeks, getMondayWeekKey } from "./notedWeeks.ts";
import type { MotivationSettings, ThirtyDayMetrics } from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ComputeMetricsParams {
  nowIso: string;
  currentMonthKey?: string;
  timeZone?: string;
  currentMonthTransactions: MonarchTransaction[];
  previousMonthTransactions: MonarchTransaction[];
  localNotes: PurchaseNote[];
  settings?: MotivationSettings;
}

export function computeThirtyDayMetrics(
  params: ComputeMetricsParams
): ThirtyDayMetrics {
  const settings = params.settings ?? DEFAULT_MOTIVATION_SETTINGS;
  const localToday = toLocalDateKey(params.nowIso, params.timeZone);
  const currentMonthKey = params.currentMonthKey ?? localToday.slice(0, 7);
  const prevMonthKey = getPreviousMonthKey(currentMonthKey);
  const unmatchedNotes = params.localNotes.filter((n) => !n.claim);

  const currentSummary = computeClearMonth({
    monthKey: currentMonthKey,
    nowIso: params.nowIso,
    transactions: params.currentMonthTransactions,
    unmatchedNotes,
    settings,
    timeZone: params.timeZone,
  });

  const prevSummary = computeClearMonth({
    monthKey: prevMonthKey,
    nowIso: params.nowIso,
    transactions: params.previousMonthTransactions,
    unmatchedNotes,
    settings,
    timeZone: params.timeZone,
  });

  const currentCov =
    currentSummary.eligibleCount > 0 ? currentSummary.percent : null;
  const prevCov = prevSummary.eligibleCount > 0 ? prevSummary.percent : null;
  const coverageDeltaPoints =
    currentCov !== null && prevCov !== null ? currentCov - prevCov : null;

  // Last 28 days split into weeks 1-2 (days 15..28 ago) vs weeks 3-4 (days 0..14 ago)
  const nowMs = Date.parse(params.nowIso);

  let notesWeeks1To2 = 0;
  let notesWeeks3To4 = 0;
  const activeRecentWeeks = new Set<string>();
  let matchedNoteCount = 0;
  let sameDayCaptureCount = 0;

  for (const note of params.localNotes) {
    const capMs = Date.parse(note.capturedAt);
    const ageDays = Number.isNaN(capMs) ? 999 : (nowMs - capMs) / DAY_MS;
    const capturedLocalDate = toLocalDateKey(note.capturedAt, params.timeZone);

    if (ageDays >= 0 && ageDays < 14) {
      notesWeeks3To4++;
    } else if (ageDays >= 14 && ageDays < 28) {
      notesWeeks1To2++;
    }

    if (ageDays >= 0 && ageDays < 28) {
      activeRecentWeeks.add(getMondayWeekKey(capturedLocalDate));
    }

    if (note.claim?.matchedDate) {
      matchedNoteCount++;
      if (capturedLocalDate === note.claim.matchedDate.slice(0, 10)) {
        sameDayCaptureCount++;
      }
    }
  }

  const weeksState = computeNotedWeeks(
    params.localNotes,
    localToday,
    params.timeZone
  );

  return {
    currentMonthCoveragePercent: currentCov,
    currentMonthNoted: currentSummary.notedCount,
    currentMonthEligible: currentSummary.eligibleCount,
    previousMonthCoveragePercent: prevCov,
    previousMonthNoted: prevSummary.notedCount,
    previousMonthEligible: prevSummary.eligibleCount,
    coverageDeltaPoints,
    notesWeeks1To2,
    notesWeeks3To4,
    activeWeeksOutOf4: Math.min(4, activeRecentWeeks.size),
    sameDayCaptureCount,
    matchedNoteCount,
    sameDayCapturePercent:
      matchedNoteCount > 0
        ? Math.round((sameDayCaptureCount / matchedNoteCount) * 100)
        : null,
    passesUsedThisMonth: weeksState.passesUsedThisMonth,
  };
}
