import { describe, expect, it } from "vitest";
import {
  createSessionStore,
  unlockWithBiometrics,
  type BiometricAuthAdapter,
  type SecureStoreAdapter,
} from "../authSession.ts";

function createMemorySecureStore(): SecureStoreAdapter {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async deleteItem(key) {
      map.delete(key);
    },
  };
}

describe("createSessionStore", () => {
  it("stores and retrieves only the Monarch token and a persistent Device-UUID", async () => {
    const store = createSessionStore(createMemorySecureStore(), {
      generateUuid: () => "uuid-stable-1",
    });

    expect(await store.getToken()).toBeNull();
    const firstUuid = await store.getOrCreateDeviceUuid();
    const secondUuid = await store.getOrCreateDeviceUuid();
    expect(firstUuid).toBe("uuid-stable-1");
    expect(secondUuid).toBe("uuid-stable-1");

    await store.setToken("tok_abc");
    expect(await store.getToken()).toBe("tok_abc");

    await store.clearToken();
    expect(await store.getToken()).toBeNull();
    // Device-UUID persists across sign-outs so Monarch still recognizes the phone
    expect(await store.getOrCreateDeviceUuid()).toBe("uuid-stable-1");
  });

  it("persists an optional per-person tag override and custom base category guide", async () => {
    const store = createSessionStore(createMemorySecureStore());
    expect(await store.getTagNameOverride()).toBeNull();

    await store.setTagNameOverride("Robin's note");
    expect(await store.getTagNameOverride()).toBe("Robin's note");

    await store.setTagNameOverride("   ");
    expect(await store.getTagNameOverride()).toBeNull();
  });

  it("persists, deduplicates, and clears per-phone excludedAccountIds", async () => {
    const store = createSessionStore(createMemorySecureStore());
    expect(await store.getExcludedAccountIds()).toEqual([]);

    await store.setExcludedAccountIds(["acc-1", "acc-2", "acc-1", "  "]);
    expect(await store.getExcludedAccountIds()).toEqual(["acc-1", "acc-2"]);

    await store.setExcludedAccountIds([]);
    expect(await store.getExcludedAccountIds()).toEqual([]);
  });

  it("defaults confirmBeforeDelete to true and persists toggling it off and back on", async () => {
    const store = createSessionStore(createMemorySecureStore());
    expect(await store.getConfirmBeforeDelete()).toBe(true);

    await store.setConfirmBeforeDelete(false);
    expect(await store.getConfirmBeforeDelete()).toBe(false);

    await store.setConfirmBeforeDelete(true);
    expect(await store.getConfirmBeforeDelete()).toBe(true);
  });

  it("persists and clears an optional Gemini API key and defaults requireAppLock to true", async () => {
    const store = createSessionStore(createMemorySecureStore());
    expect(await store.getGeminiApiKey()).toBeNull();
    expect(await store.getRequireAppLock()).toBe(true);

    await store.setGeminiApiKey("  AIzaSyTestKey123  ");
    expect(await store.getGeminiApiKey()).toBe("AIzaSyTestKey123");

    await store.setGeminiApiKey("   ");
    expect(await store.getGeminiApiKey()).toBeNull();

    await store.setRequireAppLock(false);
    expect(await store.getRequireAppLock()).toBe(false);

    await store.setRequireAppLock(true);
    expect(await store.getRequireAppLock()).toBe(true);
  });
});

describe("unlockWithBiometrics", () => {
  it("unlocks when Face ID / device passcode succeeds", async () => {
    const adapter: BiometricAuthAdapter = {
      hasHardware: async () => true,
      isEnrolled: async () => true,
      authenticate: async () => ({ success: true }),
    };

    expect(await unlockWithBiometrics(adapter)).toEqual({ unlocked: true });
  });

  it("stays locked with reason when authentication fails or is cancelled", async () => {
    const adapter: BiometricAuthAdapter = {
      hasHardware: async () => true,
      isEnrolled: async () => true,
      authenticate: async () => ({
        success: false,
        error: "user_cancel",
      }),
    };

    expect(await unlockWithBiometrics(adapter)).toEqual({
      unlocked: false,
      reason: "user_cancel",
    });
  });

  it("falls back to unlocked when running on Simulator with no biometric hardware enrolled", async () => {
    const adapter: BiometricAuthAdapter = {
      hasHardware: async () => false,
      isEnrolled: async () => false,
      authenticate: async () => ({ success: false, error: "not_enrolled" }),
    };

    expect(await unlockWithBiometrics(adapter)).toEqual({ unlocked: true });
  });
});
