import { describe, expect, it } from "vitest";
import type { MonarchCategory } from "../../monarch/types.ts";
import { validateParsedPurchase } from "../validator.ts";

const CATEGORIES: MonarchCategory[] = [
  { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  { id: "cat-sporting", name: "Sporting Goods", groupName: "Shopping" },
  { id: "cat-pets", name: "Pets", groupName: "Home" },
];

describe("validateParsedPurchase", () => {
  it("validates a clean single-part purchase and defaults purchasedAt to capturedAt", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: 50,
        purchasedAt: null,
        parts: [
          {
            categoryId: "cat-sporting",
            amount: 50,
            description: "sporting equipment for the kids",
          },
        ],
        conciseNote: "Sporting equipment for the kids",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });

    expect(result).toEqual({
      status: "parsed",
      engine: "apple",
      purchase: {
        store: "Walmart",
        approximateAmount: 50,
        purchasedAt: "2026-12-05T18:30:00Z",
        parts: [
          {
            categoryId: "cat-sporting",
            amount: 50,
            description: "sporting equipment for the kids",
          },
        ],
        primaryCategoryId: "cat-sporting",
        conciseNote: "Sporting equipment for the kids",
      },
    });
  });

  it("allows an omitted approximateAmount and preserves a spoken past date", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Target",
        approximateAmount: null,
        purchasedAt: "2026-12-04",
        parts: [
          {
            categoryId: "cat-groceries",
            amount: null,
            description: "snacks for road trip",
          },
        ],
        conciseNote: "Snacks for road trip",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });

    expect(result).toEqual({
      status: "parsed",
      engine: "gemini",
      purchase: {
        store: "Target",
        approximateAmount: null,
        purchasedAt: "2026-12-04",
        parts: [
          {
            categoryId: "cat-groceries",
            amount: null,
            description: "snacks for road trip",
          },
        ],
        primaryCategoryId: "cat-groceries",
        conciseNote: "Snacks for road trip",
      },
    });
  });

  it("picks the largest-amount part as primaryCategoryId and preserves all parts for v2", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Costco",
        approximateAmount: 120,
        purchasedAt: "2026-12-05",
        parts: [
          { categoryId: "cat-pets", amount: 30, description: "dog food" },
          { categoryId: "cat-groceries", amount: 90, description: "groceries" },
        ],
        conciseNote: "Groceries; also ~$30 dog food",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });

    expect(result).toEqual({
      status: "parsed",
      engine: "gemini",
      purchase: {
        store: "Costco",
        approximateAmount: 120,
        purchasedAt: "2026-12-05",
        parts: [
          { categoryId: "cat-pets", amount: 30, description: "dog food" },
          { categoryId: "cat-groceries", amount: 90, description: "groceries" },
        ],
        primaryCategoryId: "cat-groceries",
        conciseNote: "Groceries; also ~$30 dog food",
      },
    });
  });

  it("synthesizes conciseNote from parts when model leaves conciseNote blank", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Costco",
        approximateAmount: 120,
        purchasedAt: null,
        parts: [
          { categoryId: "cat-groceries", amount: 90, description: "groceries" },
          { categoryId: "cat-pets", amount: 30, description: "dog food" },
        ],
        conciseNote: "",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });

    expect(result.status).toBe("parsed");
    if (result.status === "parsed") {
      expect(result.purchase.primaryCategoryId).toBe("cat-groceries");
      expect(result.purchase.conciseNote).toBe("groceries; also ~$30 dog food");
    }
  });

  it("parses a JSON string output directly and returns needs_review on malformed JSON", () => {
    const valid = validateParsedPurchase({
      rawModelOutput: JSON.stringify({
        store: "Target",
        approximateAmount: 25,
        purchasedAt: null,
        parts: [
          { categoryId: "cat-groceries", amount: 25, description: "snacks" },
        ],
        conciseNote: "Snacks",
      }),
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });
    expect(valid.status).toBe("parsed");

    const invalid = validateParsedPurchase({
      rawModelOutput: "{ not valid json",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });
    expect(invalid.status).toBe("needs_review");
    expect(invalid.engine).toBe("gemini");
  });

  it("returns needs_review when store is missing or blank", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "   ",
        approximateAmount: 20,
        purchasedAt: null,
        parts: [{ categoryId: "cat-groceries", amount: 20, description: "food" }],
        conciseNote: "Food",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });

    expect(result).toMatchObject({
      status: "needs_review",
      engine: "apple",
    });
  });

  it("returns needs_review when parts are empty or contain a hallucinated categoryId", () => {
    const emptyParts = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: 50,
        purchasedAt: null,
        parts: [],
        conciseNote: "Stuff",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });
    expect(emptyParts.status).toBe("needs_review");

    const hallucinated = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: 50,
        purchasedAt: null,
        parts: [
          {
            categoryId: "cat-does-not-exist",
            amount: 50,
            description: "mystery item",
          },
        ],
        conciseNote: "Mystery item",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "gemini",
    });
    expect(hallucinated.status).toBe("needs_review");
  });

  it("returns needs_review when approximateAmount or part amount is invalid (negative or non-numeric)", () => {
    const negative = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: -50,
        purchasedAt: null,
        parts: [{ categoryId: "cat-groceries", amount: 50, description: "food" }],
        conciseNote: "Food",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(negative.status).toBe("needs_review");

    const nonNumericPart = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: 50,
        purchasedAt: null,
        parts: [
          { categoryId: "cat-groceries", amount: "fifty", description: "food" },
        ],
        conciseNote: "Food",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(nonNumericPart.status).toBe("needs_review");
  });

  it("resolves human-readable categoryName (case-insensitive or with group suffix) to real Monarch categoryId", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Chipotle",
        approximateAmount: 16,
        purchasedAt: null,
        parts: [
          {
            categoryName: "groceries (Food & Dining)",
            amount: 16,
            description: "burrito bowl",
          },
        ],
        conciseNote: "Burrito bowl",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });

    expect(result.status).toBe("parsed");
    if (result.status === "parsed") {
      expect(result.purchase.primaryCategoryId).toBe("cat-groceries");
      expect(result.purchase.parts[0]?.categoryId).toBe("cat-groceries");
    }
  });

  it("parses percentage splits and picks the highest-share part as primary", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Costco",
        approximateAmount: 100,
        purchasedAt: null,
        parts: [
          {
            categoryName: "Clothing",
            amount: null,
            percentage: 30,
            description: "Clothing",
          },
          {
            categoryName: "Groceries",
            amount: null,
            percentage: null,
            description: "Groceries",
          },
        ],
        conciseNote: "30% clothing, rest groceries",
      },
      rawText: "Spent $100 at Costco, 30% clothing and the rest groceries",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: [
        ...CATEGORIES,
        { id: "cat-clothing", name: "Clothing", groupName: "Shopping" },
      ],
      engine: "gemini",
    });

    expect(result.status).toBe("parsed");
    if (result.status === "parsed") {
      expect(result.purchase.primaryCategoryId).toBe("cat-groceries");
      expect(result.purchase.parts).toEqual([
        {
          categoryId: "cat-clothing",
          amount: null,
          percentage: 30,
          description: "Clothing",
        },
        {
          categoryId: "cat-groceries",
          amount: null,
          description: "Groceries",
        },
      ]);
    }
  });

  it("picks the implied larger remainder as primary when fixed + rest is parsed with a spoken total", () => {
    const result = validateParsedPurchase({
      rawModelOutput: {
        store: "Walmart",
        approximateAmount: 100,
        purchasedAt: null,
        parts: [
          {
            categoryName: "Clothing",
            amount: 40,
            percentage: null,
            description: "Clothing",
          },
          {
            categoryName: "Groceries",
            amount: null,
            percentage: null,
            description: "Groceries",
          },
        ],
        conciseNote: "Clothing ($40) and groceries",
      },
      rawText:
        "I spent about $100 at walmart and I want $40 to go to clothing and the rest to grocery",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: [
        ...CATEGORIES,
        { id: "cat-clothing", name: "Clothing", groupName: "Shopping" },
      ],
      engine: "gemini",
    });

    expect(result.status).toBe("parsed");
    if (result.status === "parsed") {
      expect(result.purchase.primaryCategoryId).toBe("cat-groceries");
      expect(result.purchase.parts[0]).toEqual({
        categoryId: "cat-clothing",
        amount: 40,
        description: "Clothing",
      });
      expect(result.purchase.parts[1]).toEqual({
        categoryId: "cat-groceries",
        amount: null,
        description: "Groceries",
      });
    }
  });

  it("returns needs_review when a part percentage is out of range (<= 0 or > 100)", () => {
    const tooHigh = validateParsedPurchase({
      rawModelOutput: {
        store: "Target",
        approximateAmount: 50,
        purchasedAt: null,
        parts: [
          { categoryId: "cat-groceries", amount: null, percentage: 150, description: "Food" },
        ],
        conciseNote: "Food",
      },
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(tooHigh.status).toBe("needs_review");
  });
});
