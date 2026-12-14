import { describe, expect, it } from "vitest";
import type { MonarchCategory } from "../../monarch/types.ts";
import { createAdaptiveNoteParser } from "../adaptive.ts";
import {
  createAppleNoteParser,
  type AppleFoundationModelsBridge,
} from "../apple.ts";
import { createGeminiNoteParser } from "../gemini.ts";
import { ParserTransientError } from "../types.ts";

const CATEGORIES: MonarchCategory[] = [
  { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  { id: "cat-sporting", name: "Sporting Goods", groupName: "Shopping" },
];

const SAMPLE_INPUT = {
  rawText: "Walmart about $50 on kids soccer cleats",
  capturedAt: "2026-12-05T18:30:00Z",
  categories: CATEGORIES,
  baseCategoryGuide: "## Sporting Goods\nSoccer cleats",
};

const VALID_JSON = JSON.stringify({
  store: "Walmart",
  approximateAmount: 50,
  purchasedAt: null,
  parts: [
    {
      categoryId: "cat-sporting",
      amount: 50,
      description: "kids soccer cleats",
    },
  ],
  conciseNote: "Kids soccer cleats",
});

describe("createAppleNoteParser", () => {
  it("parses via Apple Foundation Models bridge and tags result with engine apple", async () => {
    const bridge: AppleFoundationModelsBridge = {
      isAvailable: async () => true,
      generatePurchaseJson: async () => VALID_JSON,
    };

    const parser = createAppleNoteParser(bridge);
    const result = await parser.parse(SAMPLE_INPUT);

    expect(result.status).toBe("parsed");
    expect(result.engine).toBe("apple");
    if (result.status === "parsed") {
      expect(result.purchase.primaryCategoryId).toBe("cat-sporting");
    }
  });

  it("wraps Apple bridge errors as ParserTransientError", async () => {
    const bridge: AppleFoundationModelsBridge = {
      isAvailable: async () => true,
      generatePurchaseJson: async () => {
        throw new Error("Model busy");
      },
    };

    const parser = createAppleNoteParser(bridge);
    await expect(parser.parse(SAMPLE_INPUT)).rejects.toThrow(
      ParserTransientError
    );
  });
});

describe("createAdaptiveNoteParser", () => {
  it("routes to Apple Foundation Models when Apple Intelligence is available", async () => {
    let geminiCalled = false;
    const appleBridge: AppleFoundationModelsBridge = {
      isAvailable: async () => true,
      generatePurchaseJson: async () => VALID_JSON,
    };
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => {
        geminiCalled = true;
        return VALID_JSON;
      },
    });

    const adaptive = createAdaptiveNoteParser({ appleBridge, geminiParser });

    expect(await adaptive.getActiveEngine()).toBe("apple");
    const result = await adaptive.parse(SAMPLE_INPUT);
    expect(result.status).toBe("parsed");
    expect(result.engine).toBe("apple");
    expect(geminiCalled).toBe(false);
  });

  it("routes to Gemini when Apple Intelligence is unavailable", async () => {
    let appleCalled = false;
    const appleBridge: AppleFoundationModelsBridge = {
      isAvailable: async () => false,
      generatePurchaseJson: async () => {
        appleCalled = true;
        return VALID_JSON;
      },
    };
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => VALID_JSON,
    });

    const adaptive = createAdaptiveNoteParser({ appleBridge, geminiParser });

    expect(await adaptive.getActiveEngine()).toBe("gemini");
    const result = await adaptive.parse(SAMPLE_INPUT);
    expect(result.status).toBe("parsed");
    expect(result.engine).toBe("gemini");
    expect(appleCalled).toBe(false);
  });

  it("falls back to Gemini when no Apple bridge is present", async () => {
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => VALID_JSON,
    });

    const adaptive = createAdaptiveNoteParser({ geminiParser });

    expect(await adaptive.getActiveEngine()).toBe("gemini");
    const result = await adaptive.parse(SAMPLE_INPUT);
    expect(result.engine).toBe("gemini");
  });

  it("falls back to Gemini if Apple Foundation Models reports available but fails at runtime", async () => {
    const appleBridge: AppleFoundationModelsBridge = {
      isAvailable: async () => true,
      generatePurchaseJson: async () => {
        throw new Error(
          "FoundationModels.LanguageModelSession.GenerationError error -1"
        );
      },
    };
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => VALID_JSON,
    });

    const adaptive = createAdaptiveNoteParser({ appleBridge, geminiParser });
    const result = await adaptive.parse(SAMPLE_INPUT);

    expect(result.status).toBe("parsed");
    expect(result.engine).toBe("gemini");
  });

  it("falls back to Gemini as a second opinion when Apple returns needs_review for an unrecognized category", async () => {
    const appleBridge: AppleFoundationModelsBridge = {
      isAvailable: async () => true,
      generatePurchaseJson: async () =>
        JSON.stringify({
          store: "Fanatics",
          approximateAmount: 50,
          purchasedAt: null,
          parts: [
            {
              categoryName: "Shopping",
              amount: 50,
              description: "Christmas gifts",
            },
          ],
          conciseNote: "Christmas gifts at Fanatics",
        }),
    };
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => VALID_JSON,
    });

    const adaptive = createAdaptiveNoteParser({ appleBridge, geminiParser });
    const result = await adaptive.parse(SAMPLE_INPUT);

    expect(result.status).toBe("parsed");
    expect(result.engine).toBe("gemini");
    // Apple should remain the active engine for subsequent notes
    expect(await adaptive.getActiveEngine()).toBe("apple");
  });

  it("reports engine='manual' and returns needs_review cleanly when neither Apple Intelligence nor Gemini is available", async () => {
    const appleBridge: AppleFoundationModelsBridge = {
      isAvailable: async () => false,
      generatePurchaseJson: async () => {
        throw new Error("should not call");
      },
    };
    const geminiParser = createGeminiNoteParser({
      generateJson: async () => VALID_JSON,
    });

    const adaptive = createAdaptiveNoteParser({
      appleBridge,
      geminiParser,
      isGeminiAvailable: async () => false,
    });

    expect(await adaptive.getActiveEngine()).toBe("manual");
    const result = await adaptive.parse(SAMPLE_INPUT);
    expect(result.status).toBe("needs_review");
    expect(result.engine).toBe("manual");
  });
});
