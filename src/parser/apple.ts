import { buildParsePrompt } from "./prompt.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParseInput,
  type ParseResult,
} from "./types.ts";
import { validateParsedPurchase } from "./validator.ts";

export interface AppleFoundationModelsBridge {
  isAvailable(): Promise<boolean>;
  generatePurchaseJson(prompt: string): Promise<string>;
}

export function createAppleNoteParser(
  bridge: AppleFoundationModelsBridge
): NoteParser {
  return {
    async parse(input: ParseInput): Promise<ParseResult> {
      const prompt = buildParsePrompt(input);

      let rawJson: string;
      try {
        rawJson = await bridge.generatePurchaseJson(prompt);
      } catch (err) {
        if (err instanceof ParserTransientError) {
          throw err;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Apple Foundation Models request failed";
        throw new ParserTransientError(message);
      }

      return validateParsedPurchase({
        rawModelOutput: rawJson,
        rawText: input.rawText,
        capturedAt: input.capturedAt,
        categories: input.categories,
        engine: "apple",
      });
    },
  };
}
