import {
  MonarchApiError,
  MonarchAuthError,
  MonarchSessionExpiredError,
  type GetTransactionsParams,
  type LoginParams,
  type LoginResult,
  type MonarchAccount,
  type MonarchCategory,
  type MonarchClient,
  type MonarchClientOptions,
  type MonarchSplitInput,
  type MonarchSplitTransaction,
  type MonarchTag,
  type MonarchTransaction,
  type MonarchUserProfile,
  type UpdateTransactionParams,
} from "./types.ts";

const MONARCH_BASE_URL = "https://api.monarch.com";
const DEFAULT_TAG_COLOR = "#4A90D9";
const DEFAULT_TRANSACTION_PAGE_SIZE = 200;

const GET_ME_QUERY = `
  query GetMe {
    me {
      id
      name
      email
    }
  }
`;

const GET_ACCOUNTS_QUERY = `
  query GetAccounts {
    accounts {
      id
      displayName
      mask
      isHidden
      deactivatedAt
      type {
        name
        display
      }
      subtype {
        name
        display
      }
    }
  }
`;

const GET_CATEGORIES_QUERY = `
  query GetCategories {
    categories {
      id
      name
      group {
        id
        name
        type
      }
    }
  }
`;

const GET_TAGS_QUERY = `
  query GetHouseholdTransactionTags {
    householdTransactionTags {
      id
      name
      color
    }
  }
`;

const CREATE_TAG_MUTATION = `
  mutation Common_CreateTransactionTag($input: CreateTransactionTagInput!) {
    createTransactionTag(input: $input) {
      tag {
        id
        name
        color
      }
      errors {
        message
      }
    }
  }
`;

const TRANSACTION_FIELDS = `
  id
  amount
  pending
  isRecurring
  date
  notes
  needsReview
  isSplitTransaction
  account {
    id
    displayName
  }
  merchant {
    id
    name
  }
  category {
    id
    name
    group {
      id
      name
      type
    }
  }
  tags {
    id
    name
    color
  }
`;

const GET_TRANSACTIONS_QUERY = `
  query GetTransactionsList(
    $offset: Int
    $limit: Int
    $filters: TransactionFilterInput
  ) {
    allTransactions(filters: $filters) {
      totalCount
      results(offset: $offset, limit: $limit) {
        ${TRANSACTION_FIELDS}
      }
    }
  }
`;

const GET_TRANSACTION_QUERY = `
  query GetTransactionDrawer($id: UUID!, $redirectPosted: Boolean) {
    getTransaction(id: $id, redirectPosted: $redirectPosted) {
      ${TRANSACTION_FIELDS}
      hasSplitTransactions
    }
  }
`;

const UPDATE_TRANSACTION_MUTATION = `
  mutation Web_TransactionDrawerUpdateTransaction(
    $input: UpdateTransactionMutationInput!
  ) {
    updateTransaction(input: $input) {
      transaction {
        ${TRANSACTION_FIELDS}
      }
      errors {
        message
      }
    }
  }
`;

const SET_TRANSACTION_TAGS_MUTATION = `
  mutation Web_SetTransactionTags($input: SetTransactionTagsInput!) {
    setTransactionTags(input: $input) {
      transaction {
        ${TRANSACTION_FIELDS}
      }
      errors {
        message
      }
    }
  }
`;

const SPLIT_TRANSACTION_MUTATION = `
  mutation Common_SplitTransactionMutation($input: UpdateTransactionSplitMutationInput!) {
    updateTransactionSplit(input: $input) {
      errors {
        fieldErrors {
          field
          messages
        }
        message
        code
      }
      transaction {
        id
        hasSplitTransactions
        splitTransactions {
          id
          merchant {
            id
            name
          }
          category {
            id
            name
          }
          amount
          notes
        }
      }
    }
  }
`;

interface RawMonarchTransaction {
  id: string;
  date: string;
  amount: number;
  pending: boolean;
  isRecurring?: boolean | null;
  notes?: string | null;
  needsReview?: boolean | null;
  isSplitTransaction?: boolean | null;
  hasSplitTransactions?: boolean | null;
  account?: { id?: string; displayName?: string | null } | null;
  merchant?: { id?: string; name?: string | null } | null;
  category?: {
    id?: string;
    name?: string | null;
    group?: { id?: string; name?: string | null; type?: string | null } | null;
  } | null;
  tags?: Array<{ id: string; name: string; color?: string | null }> | null;
}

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

    if (payload?.errors && payload.errors.length > 0) {
      const messages = payload.errors
        .map((e) => e.message)
        .filter(Boolean)
        .join("; ");
      throw new MonarchApiError(
        messages || `Monarch GraphQL returned errors (${response.status})`,
        response.status
      );
    }

    if (!response.ok) {
      throw new MonarchApiError(
        payload?.detail ?? `Monarch GraphQL request failed (${response.status})`,
        response.status
      );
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
        trusted_device: true,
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

    async getAccounts(): Promise<MonarchAccount[]> {
      const data = await graphql<{
        accounts: Array<{
          id: string;
          displayName?: string | null;
          mask?: string | null;
          isHidden?: boolean | null;
          deactivatedAt?: string | null;
          type?: { name?: string | null; display?: string | null } | null;
          subtype?: { name?: string | null; display?: string | null } | null;
        }>;
      }>("GetAccounts", GET_ACCOUNTS_QUERY);

      return (data.accounts ?? []).map((acc) => ({
        id: acc.id,
        displayName: acc.displayName?.trim() || "Account",
        mask: acc.mask?.trim() || null,
        typeName: acc.type?.name ?? null,
        typeDisplay: acc.type?.display ?? null,
        subtypeName: acc.subtype?.name ?? null,
        subtypeDisplay: acc.subtype?.display ?? null,
        isHidden: Boolean(acc.isHidden),
        isClosed: Boolean(acc.deactivatedAt),
      }));
    },

    async getCategories(): Promise<MonarchCategory[]> {
      const data = await graphql<{
        categories: Array<{
          id: string;
          name: string;
          group?: { name?: string | null } | null;
        }>;
      }>("GetCategories", GET_CATEGORIES_QUERY);

      return data.categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        groupName: cat.group?.name ?? null,
      }));
    },

    async getTags(): Promise<MonarchTag[]> {
      const data = await graphql<{
        householdTransactionTags: Array<{
          id: string;
          name: string;
          color?: string | null;
        }>;
      }>("GetHouseholdTransactionTags", GET_TAGS_QUERY);

      return data.householdTransactionTags.map((tag) => ({
        id: tag.id,
        name: tag.name,
        color: tag.color ?? null,
      }));
    },

    async createTag(
      name: string,
      color = DEFAULT_TAG_COLOR
    ): Promise<MonarchTag> {
      const data = await graphql<{
        createTransactionTag: {
          tag: { id: string; name: string; color?: string | null } | null;
          errors?: { message?: string } | Array<{ message?: string }> | null;
        };
      }>("Common_CreateTransactionTag", CREATE_TAG_MUTATION, {
        input: { name, color },
      });

      const errorMessage = extractMutationError(
        data.createTransactionTag.errors
      );
      if (errorMessage || !data.createTransactionTag.tag) {
        throw new MonarchApiError(
          errorMessage ?? "Monarch failed to create transaction tag"
        );
      }

      const created = data.createTransactionTag.tag;
      return {
        id: created.id,
        name: created.name,
        color: created.color ?? null,
      };
    },

    async getTransactions(
      params: GetTransactionsParams
    ): Promise<MonarchTransaction[]> {
      const pageSize = params.pageSize ?? DEFAULT_TRANSACTION_PAGE_SIZE;
      const results: MonarchTransaction[] = [];
      let offset = 0;

      while (true) {
        const data = await graphql<{
          allTransactions: {
            totalCount: number;
            results: RawMonarchTransaction[];
          } | null;
        }>("GetTransactionsList", GET_TRANSACTIONS_QUERY, {
          offset,
          limit: pageSize,
          filters: {
            startDate: params.startDate,
            endDate: params.endDate,
          },
        });

        const page = data.allTransactions?.results ?? [];
        for (const raw of page) {
          results.push(normalizeTransaction(raw));
        }

        if (page.length < pageSize) {
          break;
        }
        offset += pageSize;
      }

      return results;
    },

    async getTransaction(id: string): Promise<MonarchTransaction | null> {
      const data = await graphql<{
        getTransaction: RawMonarchTransaction | null;
      }>("GetTransactionDrawer", GET_TRANSACTION_QUERY, {
        id,
        redirectPosted: true,
      });

      if (!data.getTransaction) {
        return null;
      }

      return normalizeTransaction(data.getTransaction);
    },

    async updateTransaction(
      id: string,
      updates: UpdateTransactionParams
    ): Promise<MonarchTransaction> {
      let latest: MonarchTransaction | null = null;

      const fieldInput: Record<string, unknown> = { id };
      let hasFieldUpdate = false;
      if (updates.categoryId !== undefined) {
        fieldInput.category = updates.categoryId;
        hasFieldUpdate = true;
      }
      if (updates.notes !== undefined) {
        fieldInput.notes = updates.notes;
        hasFieldUpdate = true;
      }
      if (updates.needsReview !== undefined) {
        fieldInput.needsReview = updates.needsReview;
        hasFieldUpdate = true;
      }

      if (hasFieldUpdate) {
        const data = await graphql<{
          updateTransaction: {
            transaction: RawMonarchTransaction | null;
            errors?: { message?: string } | Array<{ message?: string }> | null;
          };
        }>(
          "Web_TransactionDrawerUpdateTransaction",
          UPDATE_TRANSACTION_MUTATION,
          { input: fieldInput }
        );

        const errorMessage = extractMutationError(
          data.updateTransaction.errors
        );
        if (errorMessage || !data.updateTransaction.transaction) {
          throw new MonarchApiError(
            errorMessage ?? "Monarch failed to update transaction"
          );
        }
        latest = normalizeTransaction(data.updateTransaction.transaction);
      }

      if (updates.tagIds !== undefined) {
        const data = await graphql<{
          setTransactionTags: {
            transaction: RawMonarchTransaction | null;
            errors?: { message?: string } | Array<{ message?: string }> | null;
          };
        }>("Web_SetTransactionTags", SET_TRANSACTION_TAGS_MUTATION, {
          input: { transactionId: id, tagIds: updates.tagIds },
        });

        const errorMessage = extractMutationError(
          data.setTransactionTags.errors
        );
        if (errorMessage || !data.setTransactionTags.transaction) {
          throw new MonarchApiError(
            errorMessage ?? "Monarch failed to update transaction tags"
          );
        }
        latest = normalizeTransaction(data.setTransactionTags.transaction);
      }

      if (!latest) {
        const current = await this.getTransaction(id);
        if (!current) {
          throw new MonarchApiError(`Monarch transaction not found: ${id}`);
        }
        return current;
      }

      return latest;
    },

    async splitTransaction(
      transactionId: string,
      splits: ReadonlyArray<MonarchSplitInput>
    ): Promise<MonarchSplitTransaction[]> {
      const data = await graphql<{
        updateTransactionSplit: {
          errors?:
            | {
                message?: string;
                fieldErrors?: Array<{ field?: string; messages?: string[] }>;
              }
            | Array<{ message?: string }>
            | null;
          transaction?: {
            id: string;
            hasSplitTransactions?: boolean;
            splitTransactions?: Array<{
              id: string;
              amount: number;
              notes?: string | null;
              merchant?: { id?: string; name?: string | null } | null;
              category?: { id?: string; name?: string | null } | null;
            }> | null;
          } | null;
        };
      }>("Common_SplitTransactionMutation", SPLIT_TRANSACTION_MUTATION, {
        input: {
          transactionId,
          splitData: splits.map((s) => ({
            merchantName: s.merchantName,
            amount: s.amount,
            categoryId: s.categoryId,
          })),
        },
      });

      const errorMessage = extractMutationError(
        data.updateTransactionSplit.errors
      );
      if (errorMessage || !data.updateTransactionSplit.transaction) {
        throw new MonarchApiError(
          errorMessage ?? "Monarch failed to split transaction"
        );
      }

      const rawChildren =
        data.updateTransactionSplit.transaction.splitTransactions ?? [];
      return rawChildren.map((child) => ({
        id: child.id,
        merchantName: child.merchant?.name ?? "",
        categoryId: child.category?.id ?? null,
        categoryName: child.category?.name ?? null,
        amount: child.amount,
        notes: child.notes ?? "",
      }));
    },
  };
}

function normalizeTransaction(raw: RawMonarchTransaction): MonarchTransaction {
  return {
    id: raw.id,
    date: raw.date,
    amount: raw.amount,
    pending: raw.pending,
    isRecurring: raw.isRecurring ?? false,
    accountId: raw.account?.id ?? null,
    accountName: raw.account?.displayName ?? null,
    merchantName: raw.merchant?.name ?? "",
    categoryId: raw.category?.id ?? null,
    categoryName: raw.category?.name ?? null,
    categoryGroupName: raw.category?.group?.name ?? null,
    categoryGroupType: raw.category?.group?.type ?? null,
    notes: raw.notes ?? "",
    tags: (raw.tags ?? []).map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color ?? null,
    })),
    needsReview: raw.needsReview ?? false,
    ...(raw.isSplitTransaction ? { isSplitTransaction: true } : {}),
    ...(raw.hasSplitTransactions ? { hasSplitTransactions: true } : {}),
  };
}

function extractMutationError(
  errors:
    | {
        message?: string;
        fieldErrors?: Array<{ field?: string; messages?: string[] }>;
      }
    | Array<{ message?: string }>
    | null
    | undefined
): string | null {
  if (!errors) {
    return null;
  }
  if (Array.isArray(errors)) {
    const joined = errors
      .map((e) => e.message)
      .filter(Boolean)
      .join("; ");
    return joined || null;
  }
  const fieldMsgs = (errors.fieldErrors ?? [])
    .flatMap((fe) => fe.messages ?? [])
    .filter(Boolean);
  if (errors.message && fieldMsgs.length > 0) {
    return `${errors.message}: ${fieldMsgs.join("; ")}`;
  }
  return errors.message ?? (fieldMsgs.length > 0 ? fieldMsgs.join("; ") : null);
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
