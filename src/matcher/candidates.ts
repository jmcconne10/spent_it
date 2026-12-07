import { merchantSimilarity } from "./aliases.ts";
import type { MonarchTransaction } from "../monarch/types.ts";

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
