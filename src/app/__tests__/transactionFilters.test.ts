import { describe, expect, it } from "vitest";
import type { PurchaseNote } from "../../storage/types.ts";
import {
  computeStatusCounts,
  extractAvailableCategories,
  filterTransactions,
  resolveNoteCategoryLabel,
} from "../transactionFilters.ts";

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
    primaryCategoryId: "cat-kids",
    conciseNote: "Kids shoes",
    parts: [],
    claim: null,
    excludedTransactionIds: [],
    tieCandidateIds: [],
    updatedAt: "2026-12-05T15:00:00Z",
    ...overrides,
  };
}

describe("transactionFilters", () => {
  const categoryNameById = new Map<string, string>([
    ["cat-kids", "Kids Clothing"],
    ["cat-groceries", "Groceries"],
    ["cat-christmas", "Christmas"],
  ]);

  const sampleNotes: PurchaseNote[] = [
    makeNote({
      id: "matched-1",
      status: "matched",
      store: "Fanatics",
      conciseNote: "Christmas gift",
      capturedAt: "2026-12-04T15:00:00Z",
      primaryCategoryId: "cat-christmas",
      claim: {
        monarchTransactionId: "txn-1",
        originalCategoryId: null,
        originalNote: "",
        originalNeedsReview: false,
        originalTagIds: [],
        appliedNote: "Christmas gift",
        appliedTagId: "tag-1",
        claimedAt: "2026-12-04T16:00:00Z",
        matchedMerchantName: "FANATICS RETAIL",
        matchedAccountName: "Visa (...9955)",
        matchedCategoryId: "cat-christmas",
        matchedCategoryName: "Christmas",
      },
    }),
    makeNote({
      id: "tie-1",
      status: "matched_tie",
      store: "Target",
      conciseNote: "Paper towels",
      capturedAt: "2026-12-06T12:00:00Z",
      primaryCategoryId: "cat-groceries",
    }),
    makeNote({
      id: "review-1",
      status: "needs_review",
      store: null,
      rawText: "Paid bob 25 bucks",
      conciseNote: null,
      capturedAt: "2026-12-07T09:00:00Z",
      primaryCategoryId: null,
    }),
    makeNote({
      id: "never-1",
      status: "never_matched",
      store: "Corner Bakery",
      conciseNote: "Lunch",
      capturedAt: "2026-12-01T10:00:00Z",
      primaryCategoryId: "cat-groceries",
    }),
    makeNote({
      id: "waiting-1",
      status: "parsed_pending_match",
      store: "Costco",
      conciseNote: "Bulk snacks",
      capturedAt: "2026-12-08T10:00:00Z",
      primaryCategoryId: "cat-groceries",
    }),
    makeNote({
      id: "parsing-1",
      status: "raw_pending_parse",
      store: null,
      rawText: "Trader Joes 60 groceries",
      conciseNote: null,
      capturedAt: "2026-12-09T10:00:00Z",
      primaryCategoryId: null,
    }),
  ];

  it("computes counts for all, needs_attention, waiting, and matched status buckets", () => {
    expect(computeStatusCounts(sampleNotes)).toEqual({
      all: 6,
      needs_attention: 3,
      waiting: 2,
      matched: 1,
    });
  });

  it("resolves category labels and lists only categories present in entries with Uncategorized last", () => {
    expect(resolveNoteCategoryLabel(sampleNotes[0]!, categoryNameById)).toBe(
      "Christmas"
    );
    expect(resolveNoteCategoryLabel(sampleNotes[2]!, categoryNameById)).toBe(
      "Uncategorized"
    );

    expect(extractAvailableCategories(sampleNotes, categoryNameById)).toEqual([
      "Christmas",
      "Groceries",
      "Uncategorized",
    ]);

    // When Monarch categories haven't loaded yet, do not surface a synthetic "Categorized" chip
    expect(extractAvailableCategories(sampleNotes, new Map())).toEqual([
      "Christmas",
      "Uncategorized",
    ]);
  });

  it("combines status, category, and search query filters and sorts newest first", () => {
    const allSorted = filterTransactions(
      sampleNotes,
      { status: "all", category: null, query: "" },
      categoryNameById
    );
    expect(allSorted.map((n) => n.id)).toEqual([
      "parsing-1",
      "waiting-1",
      "review-1",
      "tie-1",
      "matched-1",
      "never-1",
    ]);

    const attentionGroceries = filterTransactions(
      sampleNotes,
      { status: "needs_attention", category: "Groceries", query: "" },
      categoryNameById
    );
    expect(attentionGroceries.map((n) => n.id)).toEqual(["tie-1", "never-1"]);

    const searchByAccount = filterTransactions(
      sampleNotes,
      { status: "matched", category: null, query: "9955" },
      categoryNameById
    );
    expect(searchByAccount.map((n) => n.id)).toEqual(["matched-1"]);

    const searchRawText = filterTransactions(
      sampleNotes,
      { status: "waiting", category: "Uncategorized", query: "trader" },
      categoryNameById
    );
    expect(searchRawText.map((n) => n.id)).toEqual(["parsing-1"]);
  });

  it("formats split category labels and matches split notes under any of their constituent categories", () => {
    const splitNote = makeNote({
      id: "split-1",
      status: "parsed_pending_match",
      store: "Walmart",
      approximateAmount: 100,
      primaryCategoryId: "cat-groceries",
      conciseNote: "Clothing and groceries",
      parts: [
        { categoryId: "cat-kids", amount: 40, description: "Kids jeans" },
        { categoryId: "cat-groceries", amount: null, description: "Groceries" },
      ],
    });

    expect(resolveNoteCategoryLabel(splitNote, categoryNameById)).toBe(
      "Split · Kids Clothing + Groceries"
    );

    const available = extractAvailableCategories([splitNote], categoryNameById);
    expect(available).toEqual(["Groceries", "Kids Clothing"]);

    const byClothing = filterTransactions(
      [splitNote],
      { status: "all", category: "Kids Clothing", query: "" },
      categoryNameById
    );
    expect(byClothing.map((n) => n.id)).toEqual(["split-1"]);

    const byGroceries = filterTransactions(
      [splitNote],
      { status: "all", category: "Groceries", query: "" },
      categoryNameById
    );
    expect(byGroceries.map((n) => n.id)).toEqual(["split-1"]);
  });
});
