export interface MonarchClientOptions {
  token?: string;
  deviceUuid: string;
  fetch?: typeof fetch;
}

export interface LoginParams {
  email: string;
  password: string;
  mfaCode?: string;
  emailOtp?: string;
}

export type LoginResult =
  | { status: "authenticated"; token: string }
  | { status: "mfa_required"; method: "totp" | "email_otp" };

export interface MonarchUserProfile {
  id: string;
  firstName: string;
  email: string;
}

export class MonarchAuthError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "MonarchAuthError";
    this.statusCode = statusCode;
  }
}

export class MonarchSessionExpiredError extends Error {
  constructor(message = "Monarch session expired. Please sign in again.") {
    super(message);
    this.name = "MonarchSessionExpiredError";
  }
}

export class MonarchApiError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "MonarchApiError";
    this.statusCode = statusCode;
  }
}

export interface MonarchClient {
  login(params: LoginParams): Promise<LoginResult>;
  getMe(): Promise<MonarchUserProfile>;
}
