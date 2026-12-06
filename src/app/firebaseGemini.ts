import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
} from "@react-native-firebase/ai";
import { getApp } from "@react-native-firebase/app";
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from "@react-native-firebase/app-check";
import { createGeminiNoteParser } from "../parser/gemini.ts";
import type { NoteParser } from "../parser/types.ts";

let appCheckInitialized = false;

export function ensureFirebaseAppCheck(): void {
  if (appCheckInitialized) {
    return;
  }
  const app = getApp();
  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    apple: {
      provider: __DEV__ ? "debug" : "appAttestWithDeviceCheckFallback",
    },
  });
  initializeAppCheck(app, {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  appCheckInitialized = true;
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
          description: Schema.string(),
        },
        optionalProperties: ["amount"],
      }),
    }),
    conciseNote: Schema.string(),
  },
  optionalProperties: ["approximateAmount", "purchasedAt"],
});

export function createFirebaseGeminiNoteParser(): NoteParser {
  return createGeminiNoteParser({
    generateJson: async (prompt: string): Promise<string> => {
      ensureFirebaseAppCheck();
      const app = getApp();
      const ai = getAI(app, { backend: new GoogleAIBackend() });
      const model = getGenerativeModel(ai, {
        model: "gemini-2.5-flash",
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: firebasePurchaseSchema,
        },
      });
      const result = await model.generateContent(prompt);
      return result.response.text();
    },
  });
}
