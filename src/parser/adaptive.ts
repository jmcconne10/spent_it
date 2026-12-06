import {
  createAppleNoteParser,
  type AppleFoundationModelsBridge,
} from "./apple.ts";
import type {
  NoteParser,
  ParseInput,
  ParseResult,
  ParserEngine,
} from "./types.ts";

export interface AdaptiveNoteParser extends NoteParser {
  getActiveEngine(): Promise<ParserEngine>;
}

export interface AdaptiveNoteParserOptions {
  appleBridge?: AppleFoundationModelsBridge | null;
  geminiParser: NoteParser;
}

export function createAdaptiveNoteParser(
  options: AdaptiveNoteParserOptions
): AdaptiveNoteParser {
  const appleParser = options.appleBridge
    ? createAppleNoteParser(options.appleBridge)
    : null;

  async function resolveEngine(): Promise<ParserEngine> {
    if (!options.appleBridge) {
      return "gemini";
    }
    try {
      return (await options.appleBridge.isAvailable()) ? "apple" : "gemini";
    } catch {
      return "gemini";
    }
  }

  return {
    getActiveEngine: resolveEngine,

    async parse(input: ParseInput): Promise<ParseResult> {
      const engine = await resolveEngine();
      if (engine === "apple" && appleParser) {
        return appleParser.parse(input);
      }
      return options.geminiParser.parse(input);
    },
  };
}
