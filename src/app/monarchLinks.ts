import { merchantSimilarity } from "../matcher/aliases.ts";
import type { MonarchTransaction } from "../monarch/types.ts";

export const MONARCH_APP_URL = "monarchmoney://";
export const MONARCH_WEB_TRANSACTIONS_URL =
  "https://app.monarch.com/transactions";

export interface UrlLinker {
  canOpenURL(url: string): Promise<boolean>;
  openURL(url: string): Promise<unknown>;
}

export function buildMonarchTransactionUrl(transactionId: string): string {
  return `${MONARCH_WEB_TRANSACTIONS_URL}/${encodeURIComponent(transactionId)}`;
}

export async function openMonarchApp(linker: UrlLinker): Promise<string> {
  try {
    const canOpenNative = await linker.canOpenURL(MONARCH_APP_URL);
    if (canOpenNative) {
      await linker.openURL(MONARCH_APP_URL);
      return MONARCH_APP_URL;
    }
  } catch {
    // Fall back to Monarch web URL when native scheme check fails.
  }
  await linker.openURL(MONARCH_WEB_TRANSACTIONS_URL);
  return MONARCH_WEB_TRANSACTIONS_URL;
}

export async function openMonarchTransaction(
  transactionId: string,
  linker: UrlLinker
): Promise<string> {
  const url = buildMonarchTransactionUrl(transactionId);
  await linker.openURL(url);
  return url;
}

export interface PartitionCandidatesParams {
  transactions: MonarchTransaction[];
  tieCandidateIds: ReadonlyArray<string>;
  linkedTransactionId?: string | null;
  store?: string | null;
}

export interface PartitionedCandidates {
  possibleMatches: MonarchTransaction[];
  otherTransactions: MonarchTransaction[];
}

export function partitionCandidateTransactions(
  params: PartitionCandidatesParams
): PartitionedCandidates {
  const byId = new Map(params.transactions.map((t) => [t.id, t]));
  const possibleMatches: MonarchTransaction[] = [];
  const seen = new Set<string>();

  const addCandidate = (txn: MonarchTransaction | undefined) => {
    if (!txn || seen.has(txn.id)) {
      return;
    }
    seen.add(txn.id);
    possibleMatches.push(txn);
  };

  if (params.tieCandidateIds.length > 0) {
    for (const id of params.tieCandidateIds) {
      addCandidate(byId.get(id));
    }
  } else if (params.store?.trim()) {
    const store = params.store.trim();
    const ranked = params.transactions
      .filter((t) => t.amount < 0)
      .map((txn) => ({
        txn,
        score: merchantSimilarity(store, txn.merchantName),
      }))
      .filter((entry) => entry.score >= 0.4)
      .sort((a, b) => b.score - a.score || b.txn.date.localeCompare(a.txn.date));

    for (const entry of ranked) {
      addCandidate(entry.txn);
    }
  }

  if (params.linkedTransactionId && !seen.has(params.linkedTransactionId)) {
    const linked = byId.get(params.linkedTransactionId);
    if (linked) {
      seen.add(linked.id);
      possibleMatches.unshift(linked);
    }
  }

  const otherTransactions = params.transactions
    .filter((t) => !seen.has(t.id))
    .sort((a, b) => b.date.localeCompare(a.date));

  return { possibleMatches, otherTransactions };
}

export function formatShortIsoDate(isoDate: string): string {
  const dateOnly = isoDate.slice(0, 10);
  const parts = dateOnly.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
