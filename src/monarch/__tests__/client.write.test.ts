import { describe, expect, it } from "vitest";
import { createMonarchClient } from "../client.ts";
import { MonarchApiError } from "../types.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MonarchClient write & single-transaction operations", () => {
  it("fetches a single transaction by ID for pre-claim verification", async () => {
    let sentVariables: Record<string, unknown> | undefined;
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        variables?: Record<string, unknown>;
      };
      sentVariables = body.variables;
      return jsonResponse({
        data: {
          getTransaction: {
            id: "txn-42",
            date: "2026-12-05",
            amount: -48.19,
            pending: false,
            notes: "Old note",
            needsReview: false,
            account: { id: "acc-1", displayName: "Chase Sapphire" },
            merchant: { id: "m-1", name: "WALMART" },
            category: { id: "cat-1", name: "Groceries" },
            tags: [{ id: "tag-2", name: "Joe's note", color: "#50B83C" }],
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const txn = await client.getTransaction("txn-42");

    expect(sentVariables).toEqual({ id: "txn-42", redirectPosted: true });
    expect(txn).toEqual({
      id: "txn-42",
      date: "2026-12-05",
      amount: -48.19,
      pending: false,
      isRecurring: false,
      accountId: "acc-1",
      accountName: "Chase Sapphire",
      merchantName: "WALMART",
      categoryId: "cat-1",
      categoryName: "Groceries",
      categoryGroupName: null,
      categoryGroupType: null,
      notes: "Old note",
      tags: [{ id: "tag-2", name: "Joe's note", color: "#50B83C" }],
      needsReview: false,
    });
  });

  it("returns null when getTransaction finds no transaction", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({ data: { getTransaction: null } });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    expect(await client.getTransaction("missing-id")).toBeNull();
  });

  it("updates category, notes, needsReview, and tags in one call", async () => {
    const operations: Array<{
      operationName: string;
      variables: Record<string, unknown>;
    }> = [];

    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        operationName: string;
        variables: Record<string, unknown>;
      };
      operations.push({
        operationName: body.operationName,
        variables: body.variables,
      });

      if (body.operationName === "Web_TransactionDrawerUpdateTransaction") {
        return jsonResponse({
          data: {
            updateTransaction: {
              transaction: {
                id: "txn-42",
                date: "2026-12-05",
                amount: -52.47,
                pending: false,
                notes: "Existing memo\nSporting equipment for the kids",
                needsReview: true,
                merchant: { id: "m-1", name: "WALMART" },
                category: { id: "cat-9", name: "Sporting Goods" },
                tags: [],
              },
              errors: null,
            },
          },
        });
      }

      return jsonResponse({
        data: {
          setTransactionTags: {
            transaction: {
              id: "txn-42",
              date: "2026-12-05",
              amount: -52.47,
              pending: false,
              notes: "Existing memo\nSporting equipment for the kids",
              needsReview: true,
              merchant: { id: "m-1", name: "WALMART" },
              category: { id: "cat-9", name: "Sporting Goods" },
              tags: [{ id: "tag-1", name: "Robin's note", color: "#4A90D9" }],
            },
            errors: null,
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const updated = await client.updateTransaction("txn-42", {
      categoryId: "cat-9",
      notes: "Existing memo\nSporting equipment for the kids",
      needsReview: true,
      tagIds: ["tag-1"],
    });

    expect(operations).toEqual([
      {
        operationName: "Web_TransactionDrawerUpdateTransaction",
        variables: {
          input: {
            id: "txn-42",
            category: "cat-9",
            notes: "Existing memo\nSporting equipment for the kids",
            needsReview: true,
          },
        },
      },
      {
        operationName: "Web_SetTransactionTags",
        variables: {
          input: {
            transactionId: "txn-42",
            tagIds: ["tag-1"],
          },
        },
      },
    ]);

    expect(updated).toEqual({
      id: "txn-42",
      date: "2026-12-05",
      amount: -52.47,
      pending: false,
      isRecurring: false,
      accountId: null,
      accountName: null,
      merchantName: "WALMART",
      categoryId: "cat-9",
      categoryName: "Sporting Goods",
      categoryGroupName: null,
      categoryGroupType: null,
      notes: "Existing memo\nSporting equipment for the kids",
      tags: [{ id: "tag-1", name: "Robin's note", color: "#4A90D9" }],
      needsReview: true,
    });
  });

  it("sends only field update mutation when tagIds is omitted (e.g. clearing needsReview)", async () => {
    const operations: string[] = [];
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        operationName: string;
        variables: Record<string, unknown>;
      };
      operations.push(body.operationName);
      return jsonResponse({
        data: {
          updateTransaction: {
            transaction: {
              id: "txn-42",
              date: "2026-12-05",
              amount: -52.47,
              pending: false,
              notes: "Sporting equipment",
              needsReview: false,
              merchant: { id: "m-1", name: "WALMART" },
              category: { id: "cat-9", name: "Sporting Goods" },
              tags: [{ id: "tag-1", name: "Robin's note", color: "#4A90D9" }],
            },
            errors: null,
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const updated = await client.updateTransaction("txn-42", {
      needsReview: false,
    });

    expect(operations).toEqual(["Web_TransactionDrawerUpdateTransaction"]);
    expect(updated.needsReview).toBe(false);
  });

  it("sends only setTransactionTags when only tagIds is provided", async () => {
    const operations: string[] = [];
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as { operationName: string };
      operations.push(body.operationName);
      return jsonResponse({
        data: {
          setTransactionTags: {
            transaction: {
              id: "txn-42",
              date: "2026-12-05",
              amount: -52.47,
              pending: false,
              notes: "",
              needsReview: false,
              merchant: { id: "m-1", name: "WALMART" },
              category: { id: "cat-1", name: "Groceries" },
              tags: [],
            },
            errors: null,
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const updated = await client.updateTransaction("txn-42", { tagIds: [] });

    expect(operations).toEqual(["Web_SetTransactionTags"]);
    expect(updated.tags).toEqual([]);
  });

  it("throws MonarchApiError when updateTransaction returns mutation errors", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: {
          updateTransaction: {
            transaction: null,
            errors: { message: "Category does not exist" },
          },
        },
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(
      client.updateTransaction("txn-42", { categoryId: "bad-cat" })
    ).rejects.toThrow(MonarchApiError);
  });

  it("splits a transaction via Common_SplitTransactionMutation and normalizes returned children", async () => {
    let sentOp = "";
    let sentVariables: Record<string, unknown> | undefined;

    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        operationName: string;
        variables: Record<string, unknown>;
      };
      sentOp = body.operationName;
      sentVariables = body.variables;
      return jsonResponse({
        data: {
          updateTransactionSplit: {
            errors: null,
            transaction: {
              id: "txn-parent",
              hasSplitTransactions: true,
              splitTransactions: [
                {
                  id: "txn-child-1",
                  amount: -40.0,
                  notes: "",
                  merchant: { id: "m-1", name: "Walmart" },
                  category: { id: "cat-cloth", name: "Clothing" },
                },
                {
                  id: "txn-child-2",
                  amount: -64.37,
                  notes: "",
                  merchant: { id: "m-1", name: "Walmart" },
                  category: { id: "cat-groc", name: "Groceries" },
                },
              ],
            },
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const splits = await client.splitTransaction("txn-parent", [
      { merchantName: "Walmart", amount: -40.0, categoryId: "cat-cloth" },
      { merchantName: "Walmart", amount: -64.37, categoryId: "cat-groc" },
    ]);

    expect(sentOp).toBe("Common_SplitTransactionMutation");
    expect(sentVariables).toEqual({
      input: {
        transactionId: "txn-parent",
        splitData: [
          { merchantName: "Walmart", amount: -40.0, categoryId: "cat-cloth" },
          { merchantName: "Walmart", amount: -64.37, categoryId: "cat-groc" },
        ],
      },
    });
    expect(splits).toEqual([
      {
        id: "txn-child-1",
        merchantName: "Walmart",
        categoryId: "cat-cloth",
        categoryName: "Clothing",
        amount: -40.0,
        notes: "",
      },
      {
        id: "txn-child-2",
        merchantName: "Walmart",
        categoryId: "cat-groc",
        categoryName: "Groceries",
        amount: -64.37,
        notes: "",
      },
    ]);
  });

  it("un-splits a transaction when passed an empty split list and throws on domain errors", async () => {
    let sentVariables: Record<string, unknown> | undefined;
    let shouldFail = false;

    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        variables: Record<string, unknown>;
      };
      sentVariables = body.variables;
      if (shouldFail) {
        return jsonResponse({
          data: {
            updateTransactionSplit: {
              errors: {
                message: "Split amounts must sum to transaction amount",
                fieldErrors: [],
              },
              transaction: null,
            },
          },
        });
      }
      return jsonResponse({
        data: {
          updateTransactionSplit: {
            errors: null,
            transaction: {
              id: "txn-parent",
              hasSplitTransactions: false,
              splitTransactions: [],
            },
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const cleared = await client.splitTransaction("txn-parent", []);
    expect(sentVariables).toEqual({
      input: { transactionId: "txn-parent", splitData: [] },
    });
    expect(cleared).toEqual([]);

    shouldFail = true;
    await expect(
      client.splitTransaction("txn-parent", [
        { merchantName: "Walmart", amount: -40, categoryId: "cat-cloth" },
      ])
    ).rejects.toThrow(MonarchApiError);
  });
});
