import { requireOptionalNativeModule } from "expo-modules-core";
import type {
  CaptureInboxBridge,
  CapturedNoteRecord,
} from "../../../src/app/captureInbox.ts";
import type { AppleFoundationModelsBridge } from "../../../src/parser/apple.ts";

interface SpentItNativeModuleShape {
  isAppleIntelligenceAvailable(): Promise<boolean>;
  generatePurchaseJson(prompt: string): Promise<string>;
  listPendingCaptures(): Promise<CapturedNoteRecord[]>;
  acknowledgeCapture(id: string): Promise<void>;
}

const nativeModule =
  requireOptionalNativeModule<SpentItNativeModuleShape>("SpentItNative");

export const appleFoundationModelsBridge: AppleFoundationModelsBridge = {
  async isAvailable(): Promise<boolean> {
    if (!nativeModule) {
      return false;
    }
    return nativeModule.isAppleIntelligenceAvailable();
  },
  async generatePurchaseJson(prompt: string): Promise<string> {
    if (!nativeModule) {
      throw new Error("SpentItNative module is not available.");
    }
    return nativeModule.generatePurchaseJson(prompt);
  },
};

export const siriCaptureInboxBridge: CaptureInboxBridge = {
  async listPendingCaptures(): Promise<CapturedNoteRecord[]> {
    if (!nativeModule) {
      return [];
    }
    return nativeModule.listPendingCaptures();
  },
  async acknowledgeCapture(id: string): Promise<void> {
    if (!nativeModule) {
      return;
    }
    await nativeModule.acknowledgeCapture(id);
  },
};
