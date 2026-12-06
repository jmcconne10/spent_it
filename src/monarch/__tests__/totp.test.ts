import { describe, expect, it } from "vitest";
import { generateTotp, resolveMfaCode } from "../totp.ts";

// Official RFC 6238 SHA-1 test secret ("12345678901234567890" in Base32)
const RFC_6238_BASE32_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("generateTotp", () => {
  it("matches official RFC 6238 6-digit SHA-1 test vectors", () => {
    // 8-digit RFC 6238 vectors are 94287082 (t=59) and 07081804 (t=1111111109) -> last 6 digits:
    expect(generateTotp(RFC_6238_BASE32_SECRET, 59_000)).toBe("287082");
    expect(generateTotp(RFC_6238_BASE32_SECRET, 1_111_111_109_000)).toBe(
      "081804"
    );
  });

  it("ignores spaces, hyphens, and lowercase in Base32 secrets", () => {
    expect(
      generateTotp("gezd gnbv-gy3t qojq gezd gnbv gy3t qojq", 59_000)
    ).toBe("287082");
  });

  it("resolveMfaCode passes through 6-digit codes and derives TOTP from Base32 seeds", () => {
    expect(resolveMfaCode(" 123 456 ")).toBe("123456");
    expect(resolveMfaCode(RFC_6238_BASE32_SECRET, 59_000)).toBe("287082");
  });
});
