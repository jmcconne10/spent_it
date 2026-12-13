import { describe, expect, it } from "vitest";
import { DEFAULT_BASE_CATEGORY_GUIDE } from "../../assets/defaultCategoryGuide.ts";
import {
  GEMINI_API_KEY_URL,
  INDEPENDENT_APP_DISCLAIMER,
  PRIVACY_POLICY_URL,
  SUPPORT_URL,
} from "../legalLinks.ts";

describe("public readiness defaults", () => {
  it("contains no personal names or local family venues in the default category guide", () => {
    const forbidden = [
      "robin",
      "la placita",
      "one tribe",
      "st michael",
      "archangel",
      "buc-ee",
      "orangetheory",
    ];
    const lower = DEFAULT_BASE_CATEGORY_GUIDE.toLowerCase();
    for (const term of forbidden) {
      expect(lower).not.toContain(term);
    }
  });

  it("exposes valid HTTPS legal/support URLs and an independent-app disclaimer", () => {
    expect(PRIVACY_POLICY_URL).toMatch(/^https:\/\//);
    expect(SUPPORT_URL).toMatch(/^https:\/\//);
    expect(GEMINI_API_KEY_URL).toMatch(/^https:\/\//);
    expect(INDEPENDENT_APP_DISCLAIMER.toLowerCase()).toContain(
      "not affiliated"
    );
  });
});
