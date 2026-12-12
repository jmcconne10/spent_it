import { normalizeMerchantName } from "../matcher/aliases.ts";
import { hasPersonNoteTag } from "../matcher/matchNote.ts";
import type { MonarchTransaction } from "../monarch/types.ts";
import type { PurchaseNote } from "../storage/types.ts";
import { toLocalDateKey } from "./dateUtils.ts";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationSettings,
} from "./types.ts";

export const DEFAULT_MOTIVATION_SETTINGS: MotivationSettings = {
  showWeeklyRun: true,
  showCaptureConfirmation: true,
  clearMonthTargetPercent: 80,
  minEligibleAmount: 5,
  includeOnlineMerchants: true,
  excludedCategoryGroups: [
    "Bills & Utilities",
    "Housing",
    "Insurance",
    "Taxes",
    "Financial",
  ],
  excludedMerchants: [],
};

const FIXED_BILL_KEYWORDS = [
  "bills",
  "utilities",
  "housing",
  "mortgage",
  "rent",
  "insurance",
  "taxes",
  "transfer",
  "credit card payment",
  "financial",
];

const ONLINE_MERCHANT_KEYWORDS = [
  "amazon",
  "amzn",
  "ebay",
  "etsy",
  "temu",
  "shein",
  "chewy",
  "wayfair",
];

const MYSTERY_MERCHANT_KEYWORDS = [
  "target",
  "walmart",
  "costco",
  "amazon",
  "sams club",
  "cvs",
  "walgreens",
  "meijer",
  "fred meyer",
  "kroger",
  "rite aid",
  "dollar general",
  "dollar tree",
  "five below",
  "marshalls",
  "tj maxx",
  "homegoods",
  "best buy",
];

const UNMATCHED_CREDIT_MIN_DAYS = 7;

export function isEligibleForClearMonth(
  txn: MonarchTransaction,
  settings: MotivationSettings = DEFAULT_MOTIVATION_SETTINGS
): boolean {
  // Expense outflows only (excludes refunds, income, credits)
  if (txn.amount >= 0) {
    return false;
  }
  if (Math.abs(txn.amount) < settings.minEligibleAmount) {
    return false;
  }
  if (txn.isRecurring === true) {
    return false;
  }
  if (
    txn.categoryGroupType &&
    txn.categoryGroupType.trim().toLowerCase() !== "expense"
  ) {
    return false;
  }

  const groupLower = txn.categoryGroupName?.trim().toLowerCase() ?? "";
  if (groupLower) {
    const excludedGroups = settings.excludedCategoryGroups.map((g) =>
      g.trim().toLowerCase()
    );
    if (
      excludedGroups.includes(groupLower) ||
      FIXED_BILL_KEYWORDS.some((kw) => groupLower.includes(kw))
    ) {
      return false;
    }
  }

  const catLower = txn.categoryName?.trim().toLowerCase() ?? "";
  if (
    catLower &&
    (catLower.includes("credit card payment") || catLower === "transfer")
  ) {
    return false;
  }

  const normalizedMerchant = normalizeMerchantName(txn.merchantName);
  if (normalizedMerchant) {
    for (const excluded of settings.excludedMerchants) {
      const normExcluded = normalizeMerchantName(excluded);
      if (
        normExcluded &&
        (normalizedMerchant === normExcluded ||
          normalizedMerchant.includes(normExcluded))
      ) {
        return false;
      }
    }
    if (
      !settings.includeOnlineMerchants &&
      ONLINE_MERCHANT_KEYWORDS.some((kw) => normalizedMerchant.includes(kw))
    ) {
      return false;
    }
  }

  return true;
}

export function isMysteryMerchant(merchantName: string): boolean {
  const normalized = normalizeMerchantName(merchantName);
  if (!normalized) {
    return false;
  }
  return MYSTERY_MERCHANT_KEYWORDS.some(
    (kw) => normalized === kw || normalized.includes(kw)
  );
}

export interface ComputeClearMonthParams {
  monthKey: string; // YYYY-MM
  nowIso: string;
  transactions: MonarchTransaction[];
  unmatchedNotes: PurchaseNote[];
  settings?: MotivationSettings;
  timeZone?: string;
}

export function computeClearMonth(
  params: ComputeClearMonthParams
): ClearMonthSummary {
  const settings = params.settings ?? DEFAULT_MOTIVATION_SETTINGS;
  const monthTxns = params.transactions.filter(
    (t) => t.date.startsWith(params.monthKey) && isEligibleForClearMonth(t, settings)
  );

  let notedCount = 0;
  let mysteryChargesSolved = 0;
  for (const txn of monthTxns) {
    if (hasPersonNoteTag(txn)) {
      notedCount++;
      if (isMysteryMerchant(txn.merchantName)) {
        mysteryChargesSolved++;
      }
    }
  }

  // Credit unmatched local notes >= 7 days old in this month against un-noted
  // eligible charges so matcher misses never penalize the ring without double-counting.
  const nowMs = Date.parse(params.nowIso);
  let creditedUnmatched = 0;
  for (const note of params.unmatchedNotes) {
    if (note.claim) {
      continue;
    }
    const anchorDate = toLocalDateKey(
      note.purchasedAt ?? note.capturedAt,
      params.timeZone
    );
    if (!anchorDate.startsWith(params.monthKey)) {
      continue;
    }
    const capturedMs = Date.parse(note.capturedAt);
    const ageDays =
      Number.isNaN(nowMs) || Number.isNaN(capturedMs)
        ? 0
        : (nowMs - capturedMs) / (24 * 60 * 60 * 1000);
    if (ageDays >= UNMATCHED_CREDIT_MIN_DAYS) {
      creditedUnmatched++;
    }
  }

  const unnotedEligible = Math.max(0, monthTxns.length - notedCount);
  const appliedCredit = Math.min(creditedUnmatched, unnotedEligible);
  const extraWithoutTxn = creditedUnmatched - appliedCredit;
  const eligibleCount = monthTxns.length + extraWithoutTxn;
  const totalNoted = notedCount + creditedUnmatched;
  const percent =
    eligibleCount > 0
      ? Math.min(100, Math.round((totalNoted / eligibleCount) * 100))
      : 0;
  const hidePercent = eligibleCount < 5;
  const isRingClosed = !hidePercent && percent >= settings.clearMonthTargetPercent;

  return {
    monthKey: params.monthKey,
    monthLabel: formatMonthName(params.monthKey),
    eligibleCount,
    notedCount: totalNoted,
    mysteryChargesSolved,
    percent,
    targetPercent: settings.clearMonthTargetPercent,
    isRingClosed,
    hidePercent,
    asOfIso: params.nowIso,
  };
}

export function buildMonthRecap(summary: ClearMonthSummary): MonthRecap {
  const purchasesWord =
    summary.notedCount === 1 ? "purchase" : "purchases";
  const mysteryWord =
    summary.mysteryChargesSolved === 1 ? "mystery charge" : "mystery charges";
  return {
    monthKey: summary.monthKey,
    monthLabel: summary.monthLabel,
    purchasesExplained: summary.notedCount,
    mysteryChargesSolved: summary.mysteryChargesSolved,
    message: `${summary.monthLabel}: ${summary.notedCount} ${purchasesWord} explained, ${summary.mysteryChargesSolved} ${mysteryWord} solved. The ring resets today.`,
  };
}

export function formatMonthName(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) {
    return monthKey;
  }
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
}

export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) {
    return monthKey;
  }
  const dt = new Date(Date.UTC(y, m - 2, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function getMonthDateBounds(monthKey: string): {
  startDate: string;
  endDate: string;
} {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) {
    return { startDate: `${monthKey}-01`, endDate: `${monthKey}-28` };
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}
