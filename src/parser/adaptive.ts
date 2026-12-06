import {
  createAppleNoteParser,
  type AppleFoundationModelsBridge,
} from "./apple.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParseInput,
  type ParseResult,
  type ParserEngine,
} from "./types.ts";

export interface AdaptiveNoteParser extends NoteParser {
  getActiveEngine(): Promise<ParserEngine>;
}

export interface AdaptiveNoteParserOptions {
  appleBridge?: AppleFoundationModelsBridge | null;
  geminiParser: NoteParser;
  onLog?: (message: string, level?: "info" | "warn" | "error") => void;
}

export function createAdaptiveNoteParser(
  options: AdaptiveNoteParserOptions
): AdaptiveNoteParser {
  const appleParser = options.appleBridge
    ? createAppleNoteParser(options.appleBridge)
    : null;
  const log = options.onLog ?? (() => {});
  let appleFailedAtRuntime = false;

  async function resolveEngine(): Promise<ParserEngine> {
    if (!options.appleBridge || appleFailedAtRuntime) {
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
        try {
          return await appleParser.parse(input);
        } catch (err) {
          if (err instanceof ParserTransientError) {
            appleFailedAtRuntime = true;
            log(
              `Apple Foundation Models failed at runtime (${err.message}); falling back to Gemini.`,
              "warn"
            );
            return options.geminiParser.parse(input);
          }
          throw err;
        }
      }
      return options.geminiParser.parse(input);
    },
  };
}
