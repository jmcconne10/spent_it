import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
} from "@react-native-firebase/ai";
import { getApp } from "@react-native-firebase/app";
import {
  getToken,
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
  type AppCheck,
} from "@react-native-firebase/app-check";
import { createGeminiNoteParser } from "../parser/gemini.ts";
import type { NoteParser } from "../parser/types.ts";
import { appLog } from "./debugLog.ts";

let appCheckReadyPromise: Promise<AppCheck> | null = null;

/**
 * Configures Firebase App Check and waits for native provider setup to complete
 * so `@react-native-firebase/ai` receives the initialized AppCheck instance.
 */
export function ensureFirebaseAppCheck(): Promise<AppCheck> {
  if (!appCheckReadyPromise) {
    appCheckReadyPromise = (async () => {
      const app = getApp();
      const provider = new ReactNativeFirebaseAppCheckProvider();
      const mode = __DEV__ ? "debug" : "appAttestWithDeviceCheckFallback";
      provider.configure({
        apple: {
          provider: mode,
        },
      });
      appLog(`Initializing Firebase App Check (${mode})...`);
      const appCheckInstance = initializeAppCheck(app, {
        provider,
        isTokenAutoRefreshEnabled: true,
      });

      // Give the native configureProvider bridge a moment to finish attaching
      // the delegate provider before requesting a token or calling AI Logic.
      await new Promise((resolve) => setTimeout(resolve, 250));

      try {
        await getToken(appCheckInstance, false);
        appLog("Firebase App Check token ready.");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        appLog(`App Check token check warning: ${msg}`, "warn");
      }

      return appCheckInstance;
    })();
  }
  return appCheckReadyPromise;
}

const firebasePurchaseSchema = Schema.object({
  properties: {
    store: Schema.string(),
    approximateAmount: Schema.number({ nullable: true }),
    purchasedAt: Schema.string({ nullable: true }),
    parts: Schema.array({
      items: Schema.object({
        properties: {
          categoryName: Schema.string(),
          amount: Schema.number({ nullable: true }),
          percentage: Schema.number({ nullable: true }),
          description: Schema.string(),
        },
        optionalProperties: ["amount", "percentage"],
      }),
    }),
    conciseNote: Schema.string(),
  },
  optionalProperties: ["approximateAmount", "purchasedAt"],
});

export function createFirebaseGeminiNoteParser(): NoteParser {
  return createGeminiNoteParser({
    generateJson: async (prompt: string): Promise<string> => {
      const appCheck = await ensureFirebaseAppCheck();
      appLog("Calling Gemini (gemini-3.5-flash-lite) via Firebase AI Logic...");
      try {
        const app = getApp();
        const ai = getAI(app, {
          backend: new GoogleAIBackend(),
          appCheck,
        });
        const model = getGenerativeModel(ai, {
          model: "gemini-3.5-flash-lite",
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: firebasePurchaseSchema,
          },
        });
        const result = await model.generateContent(prompt);
        const text = result.response.text();
        appLog(`Gemini responded (${text.length} chars).`);
        return text;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        appLog(`Gemini error: ${msg}`, "error");
        throw err;
      }
    },
  });
}
