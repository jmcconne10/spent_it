import { isSplitParts } from "../matcher/splitMath.ts";
import type { NoteStatus, PurchaseNote } from "../storage/types.ts";

export type TransactionStatusFilter =
  | "all"
  | "needs_attention"
  | "waiting"
  | "matched";

export interface TransactionFilterState {
  status: TransactionStatusFilter;
  category: string | null; // null = All Categories
  query: string;
}

export interface TransactionStatusCounts {
  all: number;
  needs_attention: number;
  waiting: number;
  matched: number;
}

export const UNCATEGORIZED_LABEL = "Uncategorized";
const UNKNOWN_CATEGORIZED_LABEL = "Categorized";

export function getStatusBucket(
  status: NoteStatus
): Exclude<TransactionStatusFilter, "all"> {
  switch (status) {
    case "matched":
      return "matched";
    case "matched_tie":
    case "needs_review":
    case "never_matched":
      return "needs_attention";
    case "raw_pending_parse":
    case "parsed_pending_match":
      return "waiting";
  }
}

export function resolveNoteCategoryNames(
  note: PurchaseNote,
  categoryNameById: ReadonlyMap<string, string>
): string[] {
  if (note.claim?.appliedSplits && note.claim.appliedSplits.length > 1) {
    const names: string[] = [];
    for (const split of note.claim.appliedSplits) {
      const name =
        split.categoryName ??
        categoryNameById.get(split.categoryId) ??
        UNKNOWN_CATEGORIZED_LABEL;
      if (!names.includes(name)) {
        names.push(name);
      }
    }
    return names.length > 0 ? names : [UNCATEGORIZED_LABEL];
  }

  if (isSplitParts(note.parts)) {
    const names: string[] = [];
    for (const part of note.parts) {
      const name =
        categoryNameById.get(part.categoryId) ?? UNKNOWN_CATEGORIZED_LABEL;
      if (!names.includes(name)) {
        names.push(name);
      }
    }
    return names.length > 0 ? names : [UNCATEGORIZED_LABEL];
  }

  if (note.claim?.matchedCategoryName) {
    return [note.claim.matchedCategoryName];
  }
  const resolvedId = note.claim?.matchedCategoryId ?? note.primaryCategoryId;
  if (!resolvedId) {
    return [UNCATEGORIZED_LABEL];
  }
  return [categoryNameById.get(resolvedId) ?? UNKNOWN_CATEGORIZED_LABEL];
}

export function resolveNoteCategoryLabel(
  note: PurchaseNote,
  categoryNameById: ReadonlyMap<string, string>
): string {
  const names = resolveNoteCategoryNames(note, categoryNameById);
  const isSplit =
    (note.claim?.appliedSplits && note.claim.appliedSplits.length > 1) ||
    isSplitParts(note.parts);
  if (isSplit) {
    return `Split · ${names.join(" + ")}`;
  }
  return names[0] ?? UNCATEGORIZED_LABEL;
}

export function computeStatusCounts(
  notes: ReadonlyArray<PurchaseNote>
): TransactionStatusCounts {
  const counts: TransactionStatusCounts = {
    all: notes.length,
    needs_attention: 0,
    waiting: 0,
    matched: 0,
  };
  for (const note of notes) {
    counts[getStatusBucket(note.status)]++;
  }
  return counts;
}

export function extractAvailableCategories(
  notes: ReadonlyArray<PurchaseNote>,
  categoryNameById: ReadonlyMap<string, string>
): string[] {
  const names = new Set<string>();
  let hasUncategorized = false;

  for (const note of notes) {
    const labels = resolveNoteCategoryNames(note, categoryNameById);
    for (const label of labels) {
      if (label === UNCATEGORIZED_LABEL) {
        hasUncategorized = true;
      } else if (label !== UNKNOWN_CATEGORIZED_LABEL) {
        names.add(label);
      }
    }
  }

  const sorted = Array.from(names).sort((a, b) => a.localeCompare(b));
  if (hasUncategorized) {
    sorted.push(UNCATEGORIZED_LABEL);
  }
  return sorted;
}

export function filterTransactions(
  notes: ReadonlyArray<PurchaseNote>,
  filter: TransactionFilterState,
  categoryNameById: ReadonlyMap<string, string>
): PurchaseNote[] {
  const query = filter.query.trim().toLowerCase();

  return notes
    .filter((note) => {
      if (
        filter.status !== "all" &&
        getStatusBucket(note.status) !== filter.status
      ) {
        return false;
      }

      const categoryNames = resolveNoteCategoryNames(note, categoryNameById);
      const categoryLabel = resolveNoteCategoryLabel(note, categoryNameById);
      if (
        filter.category !== null &&
        !categoryNames.includes(filter.category)
      ) {
        return false;
      }

      if (query) {
        const haystack = [
          note.store,
          note.conciseNote,
          note.rawText,
          note.claim?.matchedMerchantName,
          note.claim?.matchedAccountName,
          categoryLabel,
          ...categoryNames,
          ...note.parts.map((p) => p.description),
        ]
          .filter((v): v is string => Boolean(v))
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}
