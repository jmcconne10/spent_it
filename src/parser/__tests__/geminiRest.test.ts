import { describe, expect, it } from "vitest";
import { createGeminiRestNoteParser } from "../geminiRest.ts";
import { ParserTransientError, type ParseInput } from "../types.ts";

const SAMPLE_INPUT: ParseInput = {
  rawText: "Spent $42 at Target on groceries",
  capturedAt: "2026-12-13T15:00:00Z",
  categories: [
    { id: "cat-groceries", name: "Groceries", groupName: "Food & Dining" },
  ],
  baseCategoryGuide: "",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createGeminiRestNoteParser", () => {
  it("calls Google AI Studio REST endpoint with x-goog-api-key and parses structured JSON response", async () => {
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};

    const fakeFetch: typeof fetch = async (input, init = {}) => {
      capturedUrl = String(input);
      capturedHeaders = (init.headers ?? {}) as Record<string, string>;
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    store: "Target",
                    approximateAmount: 42,
                    purchasedAt: null,
                    parts: [
                      {
                        categoryName: "Groceries",
                        amount: 42,
                        percentage: null,
                        description: "Groceries",
                      },
                    ],
                    conciseNote: "Groceries",
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    const parser = createGeminiRestNoteParser({
      getApiKey: async () => "AIzaSy-test-key",
      fetch: fakeFetch,
    });

    const result = await parser.parse(SAMPLE_INPUT);
    expect(capturedUrl).toContain(
      "https://generativelanguage.googleapis.com/v1beta/models/"
    );
    expect(capturedUrl).toContain(":generateContent");
    expect(capturedHeaders["x-goog-api-key"]).toBe("AIzaSy-test-key");
    expect(result.status).toBe("parsed");
    if (result.status === "parsed") {
      expect(result.engine).toBe("gemini");
      expect(result.purchase.store).toBe("Target");
      expect(result.purchase.primaryCategoryId).toBe("cat-groceries");
    }
  });

  it("returns needs_review with a clear message on invalid API key (400/401/403)", async () => {
    const parser = createGeminiRestNoteParser({
      getApiKey: async () => "bad-key",
      fetch: async () =>
        jsonResponse({ error: { message: "API key not valid." } }, 400),
    });

    const result = await parser.parse(SAMPLE_INPUT);
    expect(result.status).toBe("needs_review");
    if (result.status === "needs_review") {
      expect(result.reason).toContain("API key");
    }
  });

  it("throws ParserTransientError on 429 rate-limit or 500 server errors", async () => {
    const parser = createGeminiRestNoteParser({
      getApiKey: async () => "AIzaSy-test-key",
      fetch: async () => jsonResponse({ error: { message: "Quota" } }, 429),
    });

    await expect(parser.parse(SAMPLE_INPUT)).rejects.toThrow(
      ParserTransientError
    );
  });

  it("returns needs_review cleanly when no Gemini API key is configured", async () => {
    const parser = createGeminiRestNoteParser({
      getApiKey: async () => null,
    });

    const result = await parser.parse(SAMPLE_INPUT);
    expect(result.status).toBe("needs_review");
    if (result.status === "needs_review") {
      expect(result.reason).toContain("Gemini API key");
    }
  });
});
