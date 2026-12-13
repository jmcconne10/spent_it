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

export interface MonarchCategory {
  id: string;
  name: string;
  groupName: string | null;
}

export interface MonarchTag {
  id: string;
  name: string;
  color: string | null;
}

export interface MonarchAccount {
  id: string;
  displayName: string;
  mask: string | null;
  typeName: string | null;
  typeDisplay: string | null;
  subtypeName: string | null;
  subtypeDisplay: string | null;
  isHidden: boolean;
  isClosed: boolean;
}

export interface MonarchTransaction {
  id: string;
  date: string;
  amount: number;
  pending: boolean;
  isRecurring?: boolean;
  accountId?: string | null;
  accountName?: string | null;
  merchantName: string;
  categoryId: string | null;
  categoryName?: string | null;
  categoryGroupName?: string | null;
  categoryGroupType?: string | null;
  notes: string;
  tags: MonarchTag[];
  needsReview: boolean;
  isSplitTransaction?: boolean;
  hasSplitTransactions?: boolean;
}

export interface GetTransactionsParams {
  startDate: string;
  endDate: string;
  pageSize?: number;
}

export interface UpdateTransactionParams {
  categoryId?: string | null;
  notes?: string;
  needsReview?: boolean;
  tagIds?: string[];
}

export interface MonarchSplitInput {
  merchantName: string;
  amount: number;
  categoryId: string;
}

export interface MonarchSplitTransaction {
  id: string;
  merchantName: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  notes: string;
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
  getAccounts(): Promise<MonarchAccount[]>;
  getCategories(): Promise<MonarchCategory[]>;
  getTags(): Promise<MonarchTag[]>;
  createTag(name: string, color?: string): Promise<MonarchTag>;
  getTransactions(params: GetTransactionsParams): Promise<MonarchTransaction[]>;
  getTransaction(id: string): Promise<MonarchTransaction | null>;
  updateTransaction(
    id: string,
    updates: UpdateTransactionParams
  ): Promise<MonarchTransaction>;
  splitTransaction(
    transactionId: string,
    splits: ReadonlyArray<MonarchSplitInput>
  ): Promise<MonarchSplitTransaction[]>;
}
