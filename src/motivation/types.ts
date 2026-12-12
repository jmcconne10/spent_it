export interface MotivationSettings {
  showWeeklyRun: boolean;
  showCaptureConfirmation: boolean;
  clearMonthTargetPercent: number;
  minEligibleAmount: number;
  includeOnlineMerchants: boolean;
  excludedCategoryGroups: string[];
  excludedMerchants: string[];
}

export interface ClearMonthSummary {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December"
  eligibleCount: number;
  notedCount: number;
  mysteryChargesSolved: number;
  percent: number;
  targetPercent: number;
  isRingClosed: boolean;
  hidePercent: boolean;
  asOfIso: string;
}

export interface NotedWeeksState {
  currentRun: number;
  bestRun: number;
  currentWeekKey: string; // Monday YYYY-MM-DD
  currentWeekNoted: boolean;
  passAvailableThisMonth: boolean;
  passesUsedThisMonth: number;
  lastPassUsedWeekKey: string | null;
  lastFreshRunWeekKey: string | null;
}

export type MotivationBannerKind =
  | "first_capture"
  | "pass_used"
  | "fresh_run"
  | "ring_closed";

export interface MotivationBanner {
  id: string;
  kind: MotivationBannerKind;
  message: string;
}

export interface MonthRecap {
  monthKey: string;
  monthLabel: string;
  purchasesExplained: number;
  mysteryChargesSolved: number;
  message: string;
}

export interface ThirtyDayMetrics {
  currentMonthCoveragePercent: number | null;
  currentMonthNoted: number;
  currentMonthEligible: number;
  previousMonthCoveragePercent: number | null;
  previousMonthNoted: number;
  previousMonthEligible: number;
  coverageDeltaPoints: number | null;
  notesWeeks1To2: number;
  notesWeeks3To4: number;
  activeWeeksOutOf4: number;
  sameDayCaptureCount: number;
  matchedNoteCount: number;
  sameDayCapturePercent: number | null;
  passesUsedThisMonth: number;
}

export interface WidgetSnapshot {
  updatedAtIso: string;
  asOfDateLabel: string;
  monthKey: string;
  monthLabel: string;
  showWeeklyRun: boolean;
  showCaptureConfirmation: boolean;
  currentRun: number;
  bestRun: number;
  passAvailableThisMonth: boolean;
  currentWeekKey: string;
  currentWeekNoted: boolean;
  clearMonthPercent: number;
  clearMonthTargetPercent: number;
  clearMonthNoted: number;
  clearMonthEligible: number;
  clearMonthClosed: boolean;
  hidePercent: boolean;
  lastMatchLine: string | null;
}
