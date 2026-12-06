import { describe, expect, it } from "vitest";
import type { MonarchCategory } from "../../monarch/types.ts";
import { createGeminiNoteParser, PURCHASE_RESPONSE_SCHEMA } from "../gemini.ts";
import { ParserTransientError } from "../types.ts";

const CATEGORIES: MonarchCategory[] = [
  { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  { id: "cat-sporting", name: "Sporting Goods", groupName: "Shopping" },
];

describe("createGeminiNoteParser", () => {
  it("builds the prompt, calls generateJson, and returns a validated ParsedPurchase", async () => {
    let seenPrompt = "";
    const parser = createGeminiNoteParser({
      generateJson: async (prompt) => {
        seenPrompt = prompt;
        return JSON.stringify({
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
        });
      },
    });

    const result = await parser.parse({
      rawText: "Just went to Walmart, about $50 on sporting equipment for the kids",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      baseCategoryGuide: "## Sporting Goods\nSports gear",
    });

    expect(seenPrompt).toContain("cat-sporting: Sporting Goods (Shopping)");
    expect(seenPrompt).toContain("## Sporting Goods");
    expect(result).toEqual({
      status: "parsed",
      engine: "gemini",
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

  it("returns needs_review when Gemini returns a hallucinated category or invalid JSON", async () => {
    const parser = createGeminiNoteParser({
      generateJson: async () =>
        JSON.stringify({
          store: "Walmart",
          approximateAmount: 50,
          purchasedAt: null,
          parts: [{ categoryId: "fake-cat", amount: 50, description: "stuff" }],
          conciseNote: "Stuff",
        }),
    });

    const result = await parser.parse({
      rawText: "Walmart $50 stuff",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: CATEGORIES,
      baseCategoryGuide: "",
    });

    expect(result.status).toBe("needs_review");
    expect(result.engine).toBe("gemini");
  });

  it("wraps transport/network errors as ParserTransientError so sync retries later", async () => {
    const parser = createGeminiNoteParser({
      generateJson: async () => {
        throw new Error("Network request failed");
      },
    });

    await expect(
      parser.parse({
        rawText: "Walmart $50 stuff",
        capturedAt: "2026-12-05T18:30:00Z",
        categories: CATEGORIES,
        baseCategoryGuide: "",
      })
    ).rejects.toThrow(ParserTransientError);
  });

  it("exports a structured JSON response schema matching the expected fields", () => {
    expect(PURCHASE_RESPONSE_SCHEMA.properties).toHaveProperty("store");
    expect(PURCHASE_RESPONSE_SCHEMA.properties).toHaveProperty("approximateAmount");
    expect(PURCHASE_RESPONSE_SCHEMA.properties).toHaveProperty("purchasedAt");
    expect(PURCHASE_RESPONSE_SCHEMA.properties).toHaveProperty("parts");
    expect(PURCHASE_RESPONSE_SCHEMA.properties).toHaveProperty("conciseNote");
  });
});
