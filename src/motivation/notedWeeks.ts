import type { PurchaseNote } from "../storage/types.ts";
import { toLocalDateKey } from "./dateUtils.ts";
import type {
  ClearMonthSummary,
  MotivationBanner,
  NotedWeeksState,
} from "./types.ts";

export const FORBIDDEN_GUILT_WORDS = [
  "missed",
  "broken",
  "lost",
  "failed",
  "behind",
  "overdue",
  "streak at risk",
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const LATE_REPAIR_GRACE_DAYS = 3;

/**
 * Returns the Monday YYYY-MM-DD key for the Monday-Sunday week containing `isoDateOrTimestamp`.
 */
export function getMondayWeekKey(isoDateOrTimestamp: string): string {
  const dateOnly = isoDateOrTimestamp.slice(0, 10);
  const [y, m, d] = dateOnly.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  const dayOfWeek = utc.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(utc.getTime() + offsetToMonday * DAY_MS);
  return monday.toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + days));
  return utc.toISOString().slice(0, 10);
}

function daysBetweenIso(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = toDate.slice(0, 10).split("-").map(Number);
  return Math.round(
    (Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / DAY_MS
  );
}

export function computeNotedWeeks(
  notes: ReadonlyArray<PurchaseNote>,
  nowIso: string,
  timeZone?: string
): NotedWeeksState {
  const nowDateKey = toLocalDateKey(nowIso, timeZone);
  const currentWeekKey = getMondayWeekKey(nowDateKey);
  const currentMonthKey = nowDateKey.slice(0, 7);

  const notedWeeks = new Set<string>();
  for (const note of notes) {
    const capturedDate = toLocalDateKey(note.capturedAt, timeZone);
    const capturedWeek = getMondayWeekKey(capturedDate);
    notedWeeks.add(capturedWeek);

    // Late repair: a backdated purchase logged within 3 days of the prior week's Sunday repairs that week
    if (note.purchasedAt) {
      const purchasedDate = toLocalDateKey(note.purchasedAt, timeZone);
      const purchasedWeek = getMondayWeekKey(purchasedDate);
      const prevWeek = addDaysIso(capturedWeek, -7);
      if (purchasedWeek === prevWeek) {
        const prevSunday = addDaysIso(prevWeek, 6);
        const daysAfterSunday = daysBetweenIso(prevSunday, capturedDate);
        if (daysAfterSunday >= 0 && daysAfterSunday <= LATE_REPAIR_GRACE_DAYS) {
          notedWeeks.add(prevWeek);
        }
      }
    }
  }

  if (notedWeeks.size === 0) {
    return {
      currentRun: 0,
      bestRun: 0,
      currentWeekKey,
      currentWeekNoted: false,
      passAvailableThisMonth: true,
      passesUsedThisMonth: 0,
      lastPassUsedWeekKey: null,
      lastFreshRunWeekKey: null,
    };
  }

  const sortedWeeks = Array.from(notedWeeks).sort();
  const firstWeek = sortedWeeks[0]!;
  const endWeek =
    sortedWeeks[sortedWeeks.length - 1]! > currentWeekKey
      ? sortedWeeks[sortedWeeks.length - 1]!
      : currentWeekKey;

  const passesUsedByMonth = new Map<string, number>();
  let currentRun = 0;
  let bestRun = 0;
  let lastPassUsedWeekKey: string | null = null;
  let lastFreshRunWeekKey: string | null = null;

  const [sy, sm, sd] = firstWeek.split("-").map(Number);
  const [ey, em, ed] = endWeek.split("-").map(Number);
  const startMs = Date.UTC(sy!, sm! - 1, sd!);
  const endMs = Date.UTC(ey!, em! - 1, ed!);

  for (let ms = startMs; ms <= endMs; ms += WEEK_MS) {
    const weekKey = new Date(ms).toISOString().slice(0, 10);
    const isNoted = notedWeeks.has(weekKey);
    const isInProgress = weekKey >= currentWeekKey;

    if (isNoted) {
      currentRun++;
      if (currentRun > bestRun) {
        bestRun = currentRun;
      }
      continue;
    }

    if (isInProgress) {
      // Current week still open; never penalize mid-week.
      continue;
    }

    if (currentRun === 0) {
      continue;
    }

    // Completed quiet week while a run is active: check monthly pass (keyed by that week's Sunday month)
    const sundayIso = addDaysIso(weekKey, 6);
    const sundayMonth = sundayIso.slice(0, 7);
    const usedInMonth = passesUsedByMonth.get(sundayMonth) ?? 0;

    if (usedInMonth < 1) {
      passesUsedByMonth.set(sundayMonth, usedInMonth + 1);
      lastPassUsedWeekKey = weekKey;
      // Preserve currentRun without incrementing
    } else {
      currentRun = 0;
      lastPassUsedWeekKey = null;
      lastFreshRunWeekKey = weekKey;
    }
  }

  const passesUsedThisMonth = passesUsedByMonth.get(currentMonthKey) ?? 0;

  return {
    currentRun,
    bestRun,
    currentWeekKey,
    currentWeekNoted: notedWeeks.has(currentWeekKey),
    passAvailableThisMonth: passesUsedThisMonth < 1,
    passesUsedThisMonth,
    lastPassUsedWeekKey,
    lastFreshRunWeekKey,
  };
}

export interface BuildBannersParams {
  totalNotesCount: number;
  weeksState: NotedWeeksState;
  clearMonth: ClearMonthSummary | null;
  showWeeklyRun: boolean;
  dismissedBannerIds: ReadonlyArray<string>;
}

export function buildActiveMotivationBanners(
  params: BuildBannersParams
): MotivationBanner[] {
  const dismissed = new Set(params.dismissedBannerIds);
  const banners: MotivationBanner[] = [];

  if (params.totalNotesCount === 1) {
    const id = "first_capture";
    if (!dismissed.has(id)) {
      banners.push({
        id,
        kind: "first_capture",
        message: "That's it. Spent It will find the charge and add your note.",
      });
    }
  }

  if (params.clearMonth?.isRingClosed) {
    const id = `ring_closed:${params.clearMonth.monthKey}`;
    if (!dismissed.has(id)) {
      banners.push({
        id,
        kind: "ring_closed",
        message: `${params.clearMonth.monthLabel} is clear.`,
      });
    }
  }

  if (
    params.showWeeklyRun &&
    params.weeksState.lastPassUsedWeekKey &&
    params.weeksState.currentRun > 0
  ) {
    const id = `pass_used:${params.weeksState.lastPassUsedWeekKey}`;
    if (!dismissed.has(id)) {
      const weekLabel = params.weeksState.currentRun === 1 ? "week" : "weeks";
      banners.push({
        id,
        kind: "pass_used",
        message: `Quiet week, so we used your pass. Still ${params.weeksState.currentRun} ${weekLabel} running.`,
      });
    }
  }

  if (
    params.showWeeklyRun &&
    params.weeksState.lastFreshRunWeekKey &&
    params.weeksState.bestRun > 0 &&
    !params.weeksState.lastPassUsedWeekKey
  ) {
    const id = `fresh_run:${params.weeksState.lastFreshRunWeekKey}`;
    if (!dismissed.has(id)) {
      const weekLabel = params.weeksState.bestRun === 1 ? "week" : "weeks";
      banners.push({
        id,
        kind: "fresh_run",
        message: `Fresh run started. Your best is still ${params.weeksState.bestRun} ${weekLabel}.`,
      });
    }
  }

  return banners;
}
