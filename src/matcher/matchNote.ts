import type { MonarchTransaction } from "../monarch/types.ts";
import { DEFAULT_MERCHANT_ALIASES, merchantSimilarity } from "./aliases.ts";

export const MATCH_WINDOW_DAYS_BACK = 7;
export const MATCH_WINDOW_DAYS_FORWARD = 10;

const MIN_MERCHANT_SIMILARITY = 0.55;
const MIN_MERCHANT_SIMILARITY_NEAR_EXACT_AMOUNT = 0.4;
const TIE_SCORE_MARGIN = 0.08;
const AMOUNT_TOLERANCE_RATIO = 0.2;
const AMOUNT_TOLERANCE_MIN_DOLLARS = 5;
const WEIGHT_STORE = 0.45;
const WEIGHT_AMOUNT = 0.45;
const WEIGHT_DATE = 0.1;
const PERSON_NOTE_TAG_PATTERN = /^.+'s note$/i;

export interface MatchableNote {
  store: string;
  approximateAmount: number | null;
  anchorDate: string; // ISO date or timestamp
  excludedTransactionIds?: ReadonlyArray<string>;
  excludedAccountIds?: ReadonlyArray<string>;
  requirePosted?: boolean;
}

export type MatchResult =
  | { status: "matched"; transaction: MonarchTransaction; score: number }
  | {
      status: "tie";
      bestGuess: MonarchTransaction;
      candidates: MonarchTransaction[];
    }
  | { status: "no_match" };

export function hasPersonNoteTag(txn: MonarchTransaction): boolean {
  return txn.tags.some((tag) => PERSON_NOTE_TAG_PATTERN.test(tag.name.trim()));
}

export function isPastMatchWindow(
  anchorDate: string,
  nowDate: string
): boolean {
  const diffDays = daysBetween(anchorDate, nowDate);
  return diffDays > MATCH_WINDOW_DAYS_FORWARD;
}

export function matchNote(
  note: MatchableNote,
  transactions: MonarchTransaction[],
  aliases: ReadonlyArray<readonly [string, string]> = DEFAULT_MERCHANT_ALIASES
): MatchResult {
  const scored: Array<{ txn: MonarchTransaction; score: number }> = [];
  const excluded = new Set(note.excludedTransactionIds ?? []);
  const excludedAccounts = new Set(note.excludedAccountIds ?? []);

  for (const txn of transactions) {
    if (excluded.has(txn.id)) {
      continue;
    }
    if (txn.accountId && excludedAccounts.has(txn.accountId)) {
      continue;
    }
    if (txn.amount >= 0) {
      continue;
    }
    if (txn.isSplitTransaction) {
      continue;
    }
    if (note.requirePosted && txn.pending) {
      continue;
    }
    if (hasPersonNoteTag(txn)) {
      continue;
    }

    const dayDelta = daysBetween(note.anchorDate, txn.date);
    if (
      dayDelta < -MATCH_WINDOW_DAYS_BACK ||
      dayDelta > MATCH_WINDOW_DAYS_FORWARD
    ) {
      continue;
    }

    const storeScore = merchantSimilarity(note.store, txn.merchantName, aliases);
    const isNearExactAmount =
      note.approximateAmount !== null &&
      isAmountNearExact(note.approximateAmount, txn.amount);
    const minStoreScore = isNearExactAmount
      ? MIN_MERCHANT_SIMILARITY_NEAR_EXACT_AMOUNT
      : MIN_MERCHANT_SIMILARITY;
    if (storeScore < minStoreScore) {
      continue;
    }

    const dateScore = scoreDateProximity(dayDelta);

    if (note.approximateAmount !== null) {
      const amountScore = scoreAmount(note.approximateAmount, txn.amount);
      if (amountScore === null) {
        continue;
      }
      const totalScore =
        WEIGHT_STORE * storeScore +
        WEIGHT_AMOUNT * amountScore +
        WEIGHT_DATE * dateScore;
      scored.push({ txn, score: totalScore });
    } else {
      const totalScore = 0.7 * storeScore + 0.3 * dateScore;
      scored.push({ txn, score: totalScore });
    }
  }

  if (scored.length === 0) {
    return { status: "no_match" };
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0]!;

  if (scored.length === 1) {
    return { status: "matched", transaction: top.txn, score: top.score };
  }

  // Omitted amounts with multiple matching store charges are always a tie (Q12).
  if (note.approximateAmount === null) {
    return {
      status: "tie",
      bestGuess: top.txn,
      candidates: scored.map((entry) => entry.txn),
    };
  }

  const second = scored[1]!;
  if (top.score - second.score <= TIE_SCORE_MARGIN) {
    return {
      status: "tie",
      bestGuess: top.txn,
      candidates: scored.map((entry) => entry.txn),
    };
  }

  return { status: "matched", transaction: top.txn, score: top.score };
}

function isAmountNearExact(spokenAmount: number, txnAmount: number): boolean {
  const actual = Math.abs(txnAmount);
  const diff = Math.abs(actual - spokenAmount);
  const nearExactTolerance = Math.max(spokenAmount * 0.03, 2);
  return diff <= nearExactTolerance;
}

function scoreAmount(spokenAmount: number, txnAmount: number): number | null {
  const actual = Math.abs(txnAmount);
  const diff = Math.abs(actual - spokenAmount);
  const tolerance = Math.max(
    spokenAmount * AMOUNT_TOLERANCE_RATIO,
    AMOUNT_TOLERANCE_MIN_DOLLARS
  );
  if (diff > tolerance) {
    return null;
  }
  return Math.max(0.2, 1 - (diff / tolerance) * 0.8);
}

function scoreDateProximity(dayDelta: number): number {
  // Credit card charges normally post 0..3 days after purchase, so penalize backward days slightly more.
  const effectiveDistance = dayDelta >= 0 ? dayDelta : Math.abs(dayDelta) * 1.15;
  return Math.max(0, 1 - effectiveDistance / 12);
}

function daysBetween(fromIso: string, toIso: string): number {
  const fromMs = parseIsoDateUtcMs(fromIso);
  const toMs = parseIsoDateUtcMs(toIso);
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
}

function parseIsoDateUtcMs(iso: string): number {
  const dateOnly = iso.slice(0, 10);
  const [y, m, d] = dateOnly.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}
