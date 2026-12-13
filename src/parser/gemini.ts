import { buildParsePrompt } from "./prompt.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParseInput,
  type ParseResult,
} from "./types.ts";
import { validateParsedPurchase } from "./validator.ts";

export interface GeminiParserOptions {
  generateJson: (prompt: string) => Promise<string>;
}

/**
 * Structured output schema matching `@react-native-firebase/ai` Schema / OpenAPI JSON Schema.
 */
export const PURCHASE_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    store: { type: "string" },
    approximateAmount: { type: "number", nullable: true },
    purchasedAt: { type: "string", nullable: true },
    parts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          categoryName: { type: "string" },
          amount: { type: "number", nullable: true },
          percentage: { type: "number", nullable: true },
          description: { type: "string" },
        },
        required: ["categoryName", "description"],
      },
    },
    conciseNote: { type: "string" },
  },
  required: ["store", "parts", "conciseNote"],
} as const;

export function createGeminiNoteParser(
  options: GeminiParserOptions
): NoteParser {
  return {
    async parse(input: ParseInput): Promise<ParseResult> {
      const prompt = buildParsePrompt(input);

      let rawJson: string;
      try {
        rawJson = await options.generateJson(prompt);
      } catch (err) {
        if (err instanceof ParserTransientError) {
          throw err;
        }
        const message =
          err instanceof Error ? err.message : "Gemini request failed";
        throw new ParserTransientError(message);
      }

      return validateParsedPurchase({
        rawModelOutput: rawJson,
        rawText: input.rawText,
        capturedAt: input.capturedAt,
        categories: input.categories,
        engine: "gemini",
      });
    },
  };
}
