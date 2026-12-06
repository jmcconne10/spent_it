import {
  MonarchApiError,
  MonarchAuthError,
  MonarchSessionExpiredError,
  type LoginParams,
  type LoginResult,
  type MonarchClient,
  type MonarchClientOptions,
  type MonarchUserProfile,
} from "./types.js";

const MONARCH_BASE_URL = "https://api.monarch.com";

const GET_ME_QUERY = `
  query GetMe {
    me {
      id
      name
      email
    }
  }
`;

export function createMonarchClient(
  options: MonarchClientOptions
): MonarchClient {
  const fetchFn = options.fetch ?? globalThis.fetch;
  let token = options.token;

  function buildHeaders(includeAuth = false): Record<string, string> {
    const headers: Record<string, string> = {
      "Client-Platform": "web",
      "Content-Type": "application/json",
      "Device-UUID": options.deviceUuid,
    };
    if (includeAuth && token) {
      headers.Authorization = `Token ${token}`;
    }
    return headers;
  }

  async function graphql<TData>(
    operationName: string,
    query: string,
    variables?: Record<string, unknown>
  ): Promise<TData> {
    if (!token) {
      throw new MonarchSessionExpiredError("No Monarch session token set.");
    }

    const response = await fetchFn(`${MONARCH_BASE_URL}/graphql`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({ operationName, query, variables }),
    });

    if (response.status === 401) {
      throw new MonarchSessionExpiredError();
    }

    const payload = await parseJsonSafely<{
      data?: TData | null;
      errors?: Array<{ message?: string }>;
      detail?: string;
    }>(response);

    if (!response.ok) {
      throw new MonarchApiError(
        payload?.detail ?? `Monarch GraphQL request failed (${response.status})`,
        response.status
      );
    }

    if (payload?.errors && payload.errors.length > 0) {
      const messages = payload.errors
        .map((e) => e.message)
        .filter(Boolean)
        .join("; ");
      throw new MonarchApiError(messages || "Monarch GraphQL returned errors");
    }

    if (!payload?.data) {
      throw new MonarchApiError("Monarch GraphQL response missing data");
    }

    return payload.data;
  }

  return {
    async login(params: LoginParams): Promise<LoginResult> {
      const payload: Record<string, unknown> = {
        username: params.email,
        password: params.password,
        supports_mfa: true,
        trusted_device: false,
      };
      if (params.mfaCode) {
        payload.totp = params.mfaCode;
      }
      if (params.emailOtp) {
        payload.email_otp = params.emailOtp;
      }

      const response = await fetchFn(`${MONARCH_BASE_URL}/auth/login/`, {
        method: "POST",
        headers: buildHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await parseJsonSafely<{
        token?: string;
        detail?: string;
        error_code?: string;
      }>(response);

      if (response.status === 403) {
        const isEmailOtp =
          data?.error_code === "EMAIL_OTP_REQUIRED" ||
          (data?.detail?.toLowerCase().includes("email") ?? false);
        return {
          status: "mfa_required",
          method: isEmailOtp ? "email_otp" : "totp",
        };
      }

      if (!response.ok || !data?.token) {
        throw new MonarchAuthError(
          data?.detail ?? `Monarch login failed (${response.status})`,
          response.status
        );
      }

      token = data.token;
      return {
        status: "authenticated",
        token,
      };
    },

    async getMe(): Promise<MonarchUserProfile> {
      const data = await graphql<{
        me: { id: string; name?: string | null; email: string } | null;
      }>("GetMe", GET_ME_QUERY);

      if (!data.me) {
        throw new MonarchApiError("Monarch profile response missing user");
      }

      return {
        id: data.me.id,
        firstName: extractFirstName(data.me.name, data.me.email),
        email: data.me.email,
      };
    },
  };
}

function extractFirstName(
  fullName: string | null | undefined,
  email: string
): string {
  const trimmed = fullName?.trim();
  if (trimmed) {
    return trimmed.split(/\s+/)[0] ?? trimmed;
  }
  return email.split("@")[0] ?? "User";
}

async function parseJsonSafely<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
