import { describe, expect, it } from "vitest";
import { createMonarchClient } from "../client.ts";
import {
  MonarchApiError,
  MonarchAuthError,
  MonarchSessionExpiredError,
} from "../types.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MonarchClient auth", () => {
  it("logs in with email and password against api.monarch.com and returns token", async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch: typeof fetch = async (input, init = {}) => {
      requests.push({ url: String(input), init });
      return jsonResponse({ token: "tok_live_abc123" });
    };

    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const result = await client.login({
      email: "joe@example.com",
      password: "secret-password",
    });

    expect(result).toEqual({
      status: "authenticated",
      token: "tok_live_abc123",
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://api.monarch.com/auth/login/");
    expect(requests[0]?.init.method).toBe("POST");

    const headers = new Headers(requests[0]?.init.headers);
    expect(headers.get("Client-Platform")).toBe("web");
    expect(headers.get("Device-UUID")).toBe("device-uuid-1234");
    expect(headers.get("Content-Type")).toBe("application/json");

    const body = JSON.parse(String(requests[0]?.init.body));
    expect(body).toEqual({
      username: "joe@example.com",
      password: "secret-password",
      supports_mfa: true,
      trusted_device: false,
    });
  });

  it("returns mfa_required on 403 and completes login when mfaCode is submitted", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const parsed = JSON.parse(String(init.body)) as Record<string, unknown>;
      bodies.push(parsed);
      if (!parsed.totp) {
        return jsonResponse({ detail: "Multi-Factor Auth Required" }, 403);
      }
      return jsonResponse({ token: "tok_mfa_ok" });
    };

    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const first = await client.login({
      email: "joe@example.com",
      password: "secret-password",
    });
    expect(first).toEqual({ status: "mfa_required", method: "totp" });

    const second = await client.login({
      email: "joe@example.com",
      password: "secret-password",
      mfaCode: "123456",
    });
    expect(second).toEqual({ status: "authenticated", token: "tok_mfa_ok" });
    expect(bodies[1]?.totp).toBe("123456");
  });

  it("detects email OTP challenge and submits email_otp on second step", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const parsed = JSON.parse(String(init.body)) as Record<string, unknown>;
      bodies.push(parsed);
      if (!parsed.email_otp) {
        return jsonResponse(
          { error_code: "EMAIL_OTP_REQUIRED", detail: "Check your email" },
          403
        );
      }
      return jsonResponse({ token: "tok_email_otp_ok" });
    };

    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const first = await client.login({
      email: "robin@example.com",
      password: "secret-password",
    });
    expect(first).toEqual({ status: "mfa_required", method: "email_otp" });

    const second = await client.login({
      email: "robin@example.com",
      password: "secret-password",
      emailOtp: "654321",
    });
    expect(second).toEqual({
      status: "authenticated",
      token: "tok_email_otp_ok",
    });
    expect(bodies[1]?.email_otp).toBe("654321");
  });

  it("throws MonarchAuthError when login fails with invalid credentials", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({ detail: "Invalid credentials" }, 400);

    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(
      client.login({ email: "joe@example.com", password: "wrong" })
    ).rejects.toThrow(MonarchAuthError);
  });

  it("fetches signed-in user profile via GraphQL using the token from login", async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch: typeof fetch = async (input, init = {}) => {
      requests.push({ url: String(input), init });
      if (String(input).endsWith("/auth/login/")) {
        return jsonResponse({ token: "tok_session_999" });
      }
      return jsonResponse({
        data: {
          me: {
            id: "user-42",
            name: "Robin McConnell",
            email: "robin@example.com",
          },
        },
      });
    };

    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await client.login({
      email: "robin@example.com",
      password: "secret-password",
    });

    const profile = await client.getMe();

    expect(profile).toEqual({
      id: "user-42",
      firstName: "Robin",
      email: "robin@example.com",
    });

    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe("https://api.monarch.com/graphql");
    const headers = new Headers(requests[1]?.init.headers);
    expect(headers.get("Authorization")).toBe("Token tok_session_999");
    expect(headers.get("Device-UUID")).toBe("device-uuid-1234");
    expect(headers.get("Client-Platform")).toBe("web");
  });

  it("throws MonarchSessionExpiredError when GraphQL returns 401", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({ detail: "Invalid token." }, 401);

    const client = createMonarchClient({
      token: "tok_expired",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(client.getMe()).rejects.toThrow(MonarchSessionExpiredError);
  });

  it("throws MonarchSessionExpiredError when calling getMe without a token", async () => {
    const client = createMonarchClient({
      deviceUuid: "device-uuid-1234",
      fetch: async () => jsonResponse({}),
    });

    await expect(client.getMe()).rejects.toThrow(MonarchSessionExpiredError);
  });

  it("throws MonarchApiError when GraphQL returns errors", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: null,
        errors: [{ message: "Internal server error" }],
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(client.getMe()).rejects.toThrow(MonarchApiError);
  });

  it("surfaces GraphQL error messages even when HTTP status is 400", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse(
        {
          errors: [{ message: 'Variable "$orderBy" is never used.' }],
        },
        400
      );

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(client.getMe()).rejects.toThrow(
      'Variable "$orderBy" is never used.'
    );
  });
});
