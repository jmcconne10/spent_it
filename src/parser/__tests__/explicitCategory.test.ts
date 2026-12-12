import { describe, expect, it } from "vitest";
import type { MonarchCategory } from "../../monarch/types.ts";
import { createAppleNoteParser } from "../apple.ts";
import { detectExplicitCategory } from "../explicitCategory.ts";
import { createGeminiNoteParser } from "../gemini.ts";
import { validateParsedPurchase } from "../validator.ts";

const CATEGORIES: MonarchCategory[] = [
  { id: "cat-fast-food", name: "Fast Food", groupName: "Food & Dining" },
  { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  { id: "cat-misc", name: "Miscellaneous", groupName: "Other" },
  { id: "cat-clothing", name: "Clothing", groupName: "Shopping" },
  { id: "cat-kids-clothing", name: "Kids Clothing", groupName: "Shopping" },
  { id: "cat-christmas", name: "Christmas", groupName: "Gifts" },
  { id: "cat-travel", name: "Travel & Vacation", groupName: "Travel" },
  { id: "cat-gas", name: "Gas", groupName: "Auto & Transport" },
];

describe("detectExplicitCategory", () => {
  it("detects explicit routing phrases including 'put in miscellaneous' and shorthand 'misc'", () => {
    expect(
      detectExplicitCategory(
        "Put in miscellaneous this was business travel food",
        CATEGORIES
      )?.id
    ).toBe("cat-misc");

    expect(
      detectExplicitCategory(
        "McDonald's $14 put it under misc for work trip",
        CATEGORIES
      )?.id
    ).toBe("cat-misc");

    expect(
      detectExplicitCategory(
        "Target $45 categorize as Kids Clothing",
        CATEGORIES
      )?.id
    ).toBe("cat-kids-clothing");

    expect(
      detectExplicitCategory("Amazon $60 goes in Christmas", CATEGORIES)?.id
    ).toBe("cat-christmas");

    expect(
      detectExplicitCategory("Uber $28 budget: Travel and Vacation", CATEGORIES)
        ?.id
    ).toBe("cat-travel");

    expect(
      detectExplicitCategory(
        "Chipotle $15 in the miscellaneous budget",
        CATEGORIES
      )?.id
    ).toBe("cat-misc");

    expect(
      detectExplicitCategory("Target $40, under Christmas", CATEGORIES)?.id
    ).toBe("cat-christmas");

    expect(
      detectExplicitCategory("Uber $28 budget:Travel and Vacation", CATEGORIES)
        ?.id
    ).toBe("cat-travel");

    expect(
      detectExplicitCategory("Chipotle $15 (put in misc)", CATEGORIES)?.id
    ).toBe("cat-misc");
  });

  it("does not misfire on casual descriptions without an explicit category routing cue", () => {
    expect(
      detectExplicitCategory(
        "Target $50 groceries and snacks for the week",
        CATEGORIES
      )
    ).toBeNull();

    expect(
      detectExplicitCategory("Put gas in the minivan $45 at Shell", CATEGORIES)
    ).toBeNull();

    expect(
      detectExplicitCategory("Had to go to gas station $45", CATEGORIES)
    ).toBeNull();

    expect(
      detectExplicitCategory("Budget groceries at Aldi $35", CATEGORIES)
    ).toBeNull();

    expect(
      detectExplicitCategory("Bought a shirt at Target for $20", CATEGORIES)
    ).toBeNull();
  });

  it("rescues an unrecognized shorthand model category (like 'Misc') and preserves split-note primary categories", () => {
    // Model echoes "Misc" instead of "Miscellaneous" -> rescued by Layer 2 instead of needs_review
    const rescued = validateParsedPurchase({
      rawModelOutput: JSON.stringify({
        store: "Chipotle",
        approximateAmount: 16,
        purchasedAt: null,
        parts: [{ categoryName: "Misc", amount: 16, description: "Work lunch" }],
        conciseNote: "Work lunch",
      }),
      rawText: "Chipotle $16 put in misc work lunch",
      capturedAt: "2026-12-11T18:00:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(rescued.status).toBe("parsed");
    if (rescued.status === "parsed") {
      expect(rescued.purchase.primaryCategoryId).toBe("cat-misc");
    }

    // Split note where secondary part already has the explicit category -> does not clobber $80 Groceries
    const split = validateParsedPurchase({
      rawModelOutput: JSON.stringify({
        store: "Target",
        approximateAmount: 100,
        purchasedAt: null,
        parts: [
          { categoryName: "Groceries", amount: 80, description: "Groceries" },
          { categoryName: "Christmas", amount: 20, description: "Gift wrap" },
        ],
        conciseNote: "Groceries; also ~$20 gift wrap",
      }),
      rawText: "Target $100: $80 groceries, $20 gift wrap goes in Christmas",
      capturedAt: "2026-12-11T18:00:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(split.status).toBe("parsed");
    if (split.status === "parsed") {
      expect(split.purchase.primaryCategoryId).toBe("cat-groceries");
      expect(split.purchase.parts[0]?.categoryId).toBe("cat-groceries");
      expect(split.purchase.parts[1]?.categoryId).toBe("cat-christmas");
    }
  });

  it("overrides a misclassified LLM category in validateParsedPurchase, Apple parser, and Gemini parser", async () => {
    const wrongModelJson = JSON.stringify({
      store: "Chipotle",
      approximateAmount: 16,
      purchasedAt: null,
      parts: [
        {
          categoryName: "Fast Food",
          amount: 16,
          description: "Business travel food",
        },
      ],
      conciseNote: "Business travel food",
    });

    const rawText =
      "Chipotle $16. Put in miscellaneous this was business travel food";

    const validated = validateParsedPurchase({
      rawModelOutput: wrongModelJson,
      rawText,
      capturedAt: "2026-12-11T18:00:00Z",
      categories: CATEGORIES,
      engine: "apple",
    });
    expect(validated.status).toBe("parsed");
    if (validated.status === "parsed") {
      expect(validated.purchase.primaryCategoryId).toBe("cat-misc");
      expect(validated.purchase.parts[0]?.categoryId).toBe("cat-misc");
    }

    const apple = createAppleNoteParser({
      isAvailable: async () => true,
      generatePurchaseJson: async () => wrongModelJson,
    });
    const appleResult = await apple.parse({
      rawText,
      capturedAt: "2026-12-11T18:00:00Z",
      categories: CATEGORIES,
      baseCategoryGuide: "",
    });
    expect(appleResult.status).toBe("parsed");
    if (appleResult.status === "parsed") {
      expect(appleResult.purchase.primaryCategoryId).toBe("cat-misc");
    }

    const gemini = createGeminiNoteParser({
      generateJson: async () => wrongModelJson,
    });
    const geminiResult = await gemini.parse({
      rawText,
      capturedAt: "2026-12-11T18:00:00Z",
      categories: CATEGORIES,
      baseCategoryGuide: "",
    });
    expect(geminiResult.status).toBe("parsed");
    if (geminiResult.status === "parsed") {
      expect(geminiResult.purchase.primaryCategoryId).toBe("cat-misc");
    }
  });
});
