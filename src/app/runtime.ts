import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";
import {
  appleFoundationModelsBridge,
  nativeFeedbackBridge,
  siriCaptureInboxBridge,
  type NativeFeedbackBridge,
} from "../../modules/spent-it-native/src/index.ts";
import { createMonarchClient } from "../monarch/client.ts";
import type { MonarchClient } from "../monarch/types.ts";
import {
  createMotivationStore,
  type MotivationStore,
} from "../motivation/motivationStore.ts";
import {
  createAdaptiveNoteParser,
  type AdaptiveNoteParser,
} from "../parser/adaptive.ts";
import { createGeminiRestNoteParser } from "../parser/geminiRest.ts";
import { createExpoSqliteExecutor } from "../storage/expoSqliteExecutor.ts";
import { createNoteRepository } from "../storage/noteRepository.ts";
import type { NoteRepository } from "../storage/types.ts";
import { createSyncService, type SyncService } from "../sync/syncService.ts";
import {
  createSessionStore,
  type BiometricAuthAdapter,
  type SessionStore,
} from "./authSession.ts";
import { drainCaptureInbox } from "./captureInbox.ts";
import {
  createCategoryGuideStore,
  type CategoryGuideStore,
} from "./categoryGuideStore.ts";
import { appLog } from "./debugLog.ts";

export interface AppRuntime {
  sessionStore: SessionStore;
  biometrics: BiometricAuthAdapter;
  repo: NoteRepository;
  motivationStore: MotivationStore;
  feedback: NativeFeedbackBridge;
  guideStore: CategoryGuideStore;
  parser: AdaptiveNoteParser;
  createMonarch(token?: string): Promise<MonarchClient>;
  createSync(monarch: MonarchClient): SyncService;
  drainSiriInbox(): Promise<number>;
}

let cachedRuntime: Promise<AppRuntime> | null = null;

export function getAppRuntime(): Promise<AppRuntime> {
  if (!cachedRuntime) {
    cachedRuntime = initAppRuntime();
  }
  return cachedRuntime;
}

async function initAppRuntime(): Promise<AppRuntime> {
  const secureStoreOptions: SecureStore.SecureStoreOptions = {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  };
  const sessionStore = createSessionStore(
    {
      getItem: (key) => SecureStore.getItemAsync(key, secureStoreOptions),
      setItem: (key, value) =>
        SecureStore.setItemAsync(key, value, secureStoreOptions),
      deleteItem: (key) => SecureStore.deleteItemAsync(key, secureStoreOptions),
    },
    {
      generateUuid: () => Crypto.randomUUID(),
    }
  );

  const biometrics: BiometricAuthAdapter = {
    hasHardware: () => LocalAuthentication.hasHardwareAsync(),
    isEnrolled: () => LocalAuthentication.isEnrolledAsync(),
    authenticate: async (promptMessage) => {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage,
        disableDeviceFallback: false,
      });
      return res.success
        ? { success: true }
        : { success: false, error: res.error };
    },
  };

  const db = await SQLite.openDatabaseAsync("spent_it.db");
  const sqlExecutor = createExpoSqliteExecutor(db);
  const repo = createNoteRepository(sqlExecutor, {
    generateId: () => Crypto.randomUUID(),
  });
  await repo.init();

  const motivationStore = createMotivationStore(sqlExecutor);
  await motivationStore.init();

  const guideFile = new File(Paths.document, "base-category-guide.md");
  const guideStore = createCategoryGuideStore({
    async readText() {
      if (!guideFile.exists) {
        return null;
      }
      return guideFile.text();
    },
    async writeText(content: string) {
      guideFile.write(content);
    },
  });

  const geminiParser = createGeminiRestNoteParser({
    getApiKey: () => sessionStore.getGeminiApiKey(),
    onLog: appLog,
  });

  const parser = createAdaptiveNoteParser({
    appleBridge: appleFoundationModelsBridge,
    geminiParser,
    isGeminiAvailable: async () =>
      Boolean(await sessionStore.getGeminiApiKey()),
    onLog: appLog,
  });

  const activeEngine = await parser.getActiveEngine();
  appLog(`Active parser engine: ${activeEngine}`);

  return {
    sessionStore,
    biometrics,
    repo,
    motivationStore,
    feedback: nativeFeedbackBridge,
    guideStore,
    parser,
    async createMonarch(token?: string): Promise<MonarchClient> {
      const deviceUuid = await sessionStore.getOrCreateDeviceUuid();
      const resolvedToken = token ?? (await sessionStore.getToken()) ?? undefined;
      return createMonarchClient({ token: resolvedToken, deviceUuid });
    },
    createSync(monarch: MonarchClient): SyncService {
      return createSyncService({
        repo,
        monarch,
        parser,
        getBaseCategoryGuide: () => guideStore.getBaseGuide(),
        tagNameOverride: () => sessionStore.getTagNameOverride(),
        getExcludedAccountIds: () => sessionStore.getExcludedAccountIds(),
        onLog: appLog,
      });
    },
    async drainSiriInbox(): Promise<number> {
      const imported = await drainCaptureInbox(siriCaptureInboxBridge, repo);
      return imported.length;
    },
  };
}
