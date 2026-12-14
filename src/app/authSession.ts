export interface SecureStoreAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export interface SessionStore {
  getToken(): Promise<string | null>;
  setToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  getOrCreateDeviceUuid(): Promise<string>;
  getTagNameOverride(): Promise<string | null>;
  setTagNameOverride(tagName: string | null): Promise<void>;
  getExcludedAccountIds(): Promise<string[]>;
  setExcludedAccountIds(accountIds: ReadonlyArray<string>): Promise<void>;
  getConfirmBeforeDelete(): Promise<boolean>;
  setConfirmBeforeDelete(confirm: boolean): Promise<void>;
  getGeminiApiKey(): Promise<string | null>;
  setGeminiApiKey(apiKey: string | null): Promise<void>;
  getRequireAppLock(): Promise<boolean>;
  setRequireAppLock(requireLock: boolean): Promise<void>;
}

export interface SessionStoreOptions {
  generateUuid?: () => string;
}

const KEY_MONARCH_TOKEN = "spent_it.monarch_token";
const KEY_DEVICE_UUID = "spent_it.device_uuid";
const KEY_TAG_OVERRIDE = "spent_it.tag_override";
const KEY_EXCLUDED_ACCOUNT_IDS = "spent_it.excluded_account_ids";
const KEY_CONFIRM_BEFORE_DELETE = "spent_it.confirm_before_delete";
const KEY_GEMINI_API_KEY = "spent_it.gemini_api_key";
const KEY_REQUIRE_APP_LOCK = "spent_it.require_app_lock";

function normalizeAccountIds(raw: ReadonlyArray<unknown>): string[] {
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );
}

export function createSessionStore(
  secureStore: SecureStoreAdapter,
  options: SessionStoreOptions = {}
): SessionStore {
  const generateUuid = options.generateUuid ?? defaultGenerateUuid;

  return {
    async getToken(): Promise<string | null> {
      return secureStore.getItem(KEY_MONARCH_TOKEN);
    },

    async setToken(token: string): Promise<void> {
      await secureStore.setItem(KEY_MONARCH_TOKEN, token);
    },

    async clearToken(): Promise<void> {
      await secureStore.deleteItem(KEY_MONARCH_TOKEN);
    },

    async getOrCreateDeviceUuid(): Promise<string> {
      const existing = await secureStore.getItem(KEY_DEVICE_UUID);
      if (existing) {
        return existing;
      }
      const created = generateUuid();
      await secureStore.setItem(KEY_DEVICE_UUID, created);
      return created;
    },

    async getTagNameOverride(): Promise<string | null> {
      return secureStore.getItem(KEY_TAG_OVERRIDE);
    },

    async setTagNameOverride(tagName: string | null): Promise<void> {
      const trimmed = tagName?.trim() ?? "";
      if (!trimmed) {
        await secureStore.deleteItem(KEY_TAG_OVERRIDE);
        return;
      }
      await secureStore.setItem(KEY_TAG_OVERRIDE, trimmed);
    },

    async getExcludedAccountIds(): Promise<string[]> {
      const raw = await secureStore.getItem(KEY_EXCLUDED_ACCOUNT_IDS);
      if (!raw) {
        return [];
      }
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? normalizeAccountIds(parsed) : [];
      } catch {
        return [];
      }
    },

    async setExcludedAccountIds(
      accountIds: ReadonlyArray<string>
    ): Promise<void> {
      const cleaned = normalizeAccountIds(accountIds);
      if (cleaned.length === 0) {
        await secureStore.deleteItem(KEY_EXCLUDED_ACCOUNT_IDS);
        return;
      }
      await secureStore.setItem(
        KEY_EXCLUDED_ACCOUNT_IDS,
        JSON.stringify(cleaned)
      );
    },

    async getConfirmBeforeDelete(): Promise<boolean> {
      const raw = await secureStore.getItem(KEY_CONFIRM_BEFORE_DELETE);
      return raw !== "false";
    },

    async setConfirmBeforeDelete(confirm: boolean): Promise<void> {
      await secureStore.setItem(
        KEY_CONFIRM_BEFORE_DELETE,
        confirm ? "true" : "false"
      );
    },

    async getGeminiApiKey(): Promise<string | null> {
      const raw = await secureStore.getItem(KEY_GEMINI_API_KEY);
      const trimmed = raw?.trim() ?? "";
      return trimmed || null;
    },

    async setGeminiApiKey(apiKey: string | null): Promise<void> {
      const trimmed = apiKey?.trim() ?? "";
      if (!trimmed) {
        await secureStore.deleteItem(KEY_GEMINI_API_KEY);
        return;
      }
      await secureStore.setItem(KEY_GEMINI_API_KEY, trimmed);
    },

    async getRequireAppLock(): Promise<boolean> {
      const raw = await secureStore.getItem(KEY_REQUIRE_APP_LOCK);
      return raw !== "false";
    },

    async setRequireAppLock(requireLock: boolean): Promise<void> {
      await secureStore.setItem(
        KEY_REQUIRE_APP_LOCK,
        requireLock ? "true" : "false"
      );
    },
  };
}

export interface BiometricAuthAdapter {
  hasHardware(): Promise<boolean>;
  isEnrolled(): Promise<boolean>;
  authenticate(promptMessage: string): Promise<{
    success: boolean;
    error?: string;
  }>;
}

export type UnlockResult =
  | { unlocked: true }
  | { unlocked: false; reason: string };

export async function unlockWithBiometrics(
  adapter: BiometricAuthAdapter
): Promise<UnlockResult> {
  const hasHardware = await adapter.hasHardware();
  const isEnrolled = await adapter.isEnrolled();
  if (!hasHardware || !isEnrolled) {
    return { unlocked: true };
  }

  const result = await adapter.authenticate("Unlock Spent It");
  if (result.success) {
    return { unlocked: true };
  }
  return {
    unlocked: false,
    reason: result.error ?? "Authentication failed",
  };
}

function defaultGenerateUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
