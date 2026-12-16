import { PURCHASE_RESPONSE_SCHEMA } from "./gemini.ts";
import { buildParsePrompt } from "./prompt.ts";
import {
  ParserTransientError,
  type NoteParser,
  type ParseInput,
  type ParseResult,
} from "./types.ts";
import { validateParsedPurchase } from "./validator.ts";

export const DEFAULT_GEMINI_REST_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_TIMEOUT_MS = 20_000;

export interface GeminiRestParserOptions {
  getApiKey: () => Promise<string | null>;
  model?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  onLog?: (message: string, level?: "info" | "warn" | "error") => void;
}

/**
 * Direct Google AI Studio Gemini REST parser using a user-provided API key
 * (zero server/Firebase dependency).
 */
export function createGeminiRestNoteParser(
  options: GeminiRestParserOptions
): NoteParser {
  const model = options.model ?? DEFAULT_GEMINI_REST_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetch ?? globalThis.fetch;
  const log = options.onLog ?? (() => {});

  return {
    async parse(input: ParseInput): Promise<ParseResult> {
      const apiKey = (await options.getApiKey())?.trim();
      if (!apiKey) {
        const reason =
          "No Gemini API key configured. Add a free Gemini API key in Settings or categorize this note manually.";
        log(reason, "warn");
        return {
          status: "needs_review",
          reason,
          engine: "gemini",
        };
      }

      const prompt = buildParsePrompt(input);
      log(`Calling Gemini REST (${model})...`);

      let response: Response;
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
      try {
        response = await fetchFn(
          `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: PURCHASE_RESPONSE_SCHEMA,
              },
            }),
          }
        );
      } catch (err) {
        const msg =
          err instanceof Error && err.name === "AbortError"
            ? `Request timed out after ${Math.round(timeoutMs / 1000)}s`
            : err instanceof Error
              ? err.message
              : String(err);
        throw new ParserTransientError(`Network error calling Gemini: ${msg}`);
      } finally {
        clearTimeout(timeoutHandle);
      }

      const payload = (await response.json().catch(() => null)) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        error?: { message?: string; status?: string };
      } | null;

      if (!response.ok) {
        const apiMsg =
          payload?.error?.message ?? `Gemini returned HTTP ${response.status}`;
        if (
          response.status === 400 ||
          response.status === 401 ||
          response.status === 403
        ) {
          const isKeyError =
            response.status === 401 ||
            response.status === 403 ||
            /\b(api\s*key|key|permission|unauthorized|invalid_argument.*key)\b/i.test(
              apiMsg
            );
          const reason = isKeyError
            ? `Gemini API key error: ${apiMsg}. Check your key in Settings.`
            : `Gemini request error: ${apiMsg}`;
          log(reason, "warn");
          return {
            status: "needs_review",
            reason,
            engine: "gemini",
          };
        }
        throw new ParserTransientError(apiMsg);
      }

      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (!text.trim()) {
        throw new ParserTransientError("Gemini returned an empty response.");
      }

      log(`Gemini REST responded (${text.length} chars).`);
      return validateParsedPurchase({
        rawModelOutput: text,
        rawText: input.rawText,
        capturedAt: input.capturedAt,
        categories: input.categories,
        engine: "gemini",
      });
    },
  };
}
