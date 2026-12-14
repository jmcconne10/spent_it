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
  isGeminiAvailable?: () => Promise<boolean>;
  onLog?: (message: string, level?: "info" | "warn" | "error") => void;
}

const MANUAL_FALLBACK_REASON =
  "No AI parser configured on this device. Add a free Gemini API key in Settings or categorize this note manually.";

export function createAdaptiveNoteParser(
  options: AdaptiveNoteParserOptions
): AdaptiveNoteParser {
  const appleParser = options.appleBridge
    ? createAppleNoteParser(options.appleBridge)
    : null;
  const log = options.onLog ?? (() => {});
  let appleFailedAtRuntime = false;

  async function checkGeminiAvailable(): Promise<boolean> {
    if (!options.isGeminiAvailable) {
      return true;
    }
    try {
      return await options.isGeminiAvailable();
    } catch {
      return false;
    }
  }

  async function resolveEngine(): Promise<ParserEngine> {
    if (options.appleBridge && !appleFailedAtRuntime) {
      try {
        if (await options.appleBridge.isAvailable()) {
          return "apple";
        }
      } catch {
        // Fall through to Gemini / manual check
      }
    }
    return (await checkGeminiAvailable()) ? "gemini" : "manual";
  }

  return {
    getActiveEngine: resolveEngine,

    async parse(input: ParseInput): Promise<ParseResult> {
      const engine = await resolveEngine();
      if (engine === "apple" && appleParser) {
        try {
          const appleResult = await appleParser.parse(input);
          if (appleResult.status === "parsed") {
            return appleResult;
          }
          if (!(await checkGeminiAvailable())) {
            return appleResult;
          }
          log(
            `Apple parse needed review (${appleResult.reason}); trying Gemini second opinion.`,
            "warn"
          );
          try {
            return await options.geminiParser.parse(input);
          } catch (geminiErr) {
            const msg =
              geminiErr instanceof Error
                ? geminiErr.message
                : String(geminiErr);
            log(
              `Gemini second opinion failed (${msg}); keeping Apple needs_review result.`,
              "warn"
            );
            return appleResult;
          }
        } catch (err) {
          if (err instanceof ParserTransientError) {
            appleFailedAtRuntime = true;
            if (!(await checkGeminiAvailable())) {
              log(
                `Apple Foundation Models failed at runtime (${err.message}) and no Gemini API key is configured.`,
                "warn"
              );
              return {
                status: "needs_review",
                reason: MANUAL_FALLBACK_REASON,
                engine: "manual",
              };
            }
            log(
              `Apple Foundation Models failed at runtime (${err.message}); falling back to Gemini.`,
              "warn"
            );
            return options.geminiParser.parse(input);
          }
          throw err;
        }
      }

      if (engine === "manual") {
        return {
          status: "needs_review",
          reason: MANUAL_FALLBACK_REASON,
          engine: "manual",
        };
      }

      return options.geminiParser.parse(input);
    },
  };
}
