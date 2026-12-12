import { describe, expect, it } from "vitest";
import {
  formatAccountDisplayName,
  partitionVisibleAccounts,
} from "../accounts.ts";
import { createMonarchClient } from "../client.ts";
import { MonarchApiError } from "../types.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MonarchClient read operations", () => {
  it("fetches and normalizes Monarch categories with group names", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: {
          categories: [
            {
              id: "cat-1",
              name: "Groceries",
              group: { id: "grp-1", name: "Food & Dining", type: "expense" },
            },
            {
              id: "cat-2",
              name: "Sporting Goods",
              group: { id: "grp-2", name: "Shopping", type: "expense" },
            },
            {
              id: "cat-3",
              name: "Uncategorized",
              group: null,
            },
          ],
        },
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const categories = await client.getCategories();

    expect(categories).toEqual([
      { id: "cat-1", name: "Groceries", groupName: "Food & Dining" },
      { id: "cat-2", name: "Sporting Goods", groupName: "Shopping" },
      { id: "cat-3", name: "Uncategorized", groupName: null },
    ]);
  });

  it("fetches household transaction tags", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: {
          householdTransactionTags: [
            { id: "tag-1", name: "Robin's note", color: "#4A90D9" },
            { id: "tag-2", name: "Joe's note", color: "#50B83C" },
          ],
        },
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const tags = await client.getTags();

    expect(tags).toEqual([
      { id: "tag-1", name: "Robin's note", color: "#4A90D9" },
      { id: "tag-2", name: "Joe's note", color: "#50B83C" },
    ]);
  });

  it("creates a transaction tag and returns the created tag", async () => {
    let sentVariables: Record<string, unknown> | undefined;
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        variables?: Record<string, unknown>;
      };
      sentVariables = body.variables;
      return jsonResponse({
        data: {
          createTransactionTag: {
            tag: { id: "tag-9", name: "Robin's note", color: "#4A90D9" },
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

    const tag = await client.createTag("Robin's note", "#4A90D9");

    expect(tag).toEqual({
      id: "tag-9",
      name: "Robin's note",
      color: "#4A90D9",
    });
    expect(sentVariables).toEqual({
      input: { name: "Robin's note", color: "#4A90D9" },
    });
  });

  it("throws MonarchApiError when createTag returns domain errors", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: {
          createTransactionTag: {
            tag: null,
            errors: { message: "Tag already exists" },
          },
        },
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    await expect(client.createTag("Robin's note")).rejects.toThrow(
      MonarchApiError
    );
  });

  it("fetches and normalizes transactions for a date range", async () => {
    let sentVariables: Record<string, unknown> | undefined;
    let sentQuery = "";
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      sentVariables = body.variables;
      sentQuery = body.query ?? "";
      return jsonResponse({
        data: {
          allTransactions: {
            totalCount: 2,
            results: [
              {
                id: "txn-1",
                date: "2026-12-05",
                amount: -52.47,
                pending: false,
                isRecurring: true,
                notes: "Existing memo",
                needsReview: false,
                account: { id: "acc-1", displayName: "Chase Sapphire" },
                merchant: { id: "m-1", name: "WM SUPERCENTER #1234" },
                category: {
                  id: "cat-2",
                  name: "Sporting Goods",
                  group: { id: "grp-1", name: "Shopping", type: "expense" },
                },
                tags: [{ id: "tag-1", name: "Robin's note", color: "#4A90D9" }],
              },
              {
                id: "txn-2",
                date: "2026-12-06",
                amount: -18.0,
                pending: true,
                isRecurring: false,
                notes: null,
                needsReview: true,
                account: null,
                merchant: null,
                category: null,
                tags: [],
              },
            ],
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const txns = await client.getTransactions({
      startDate: "2026-11-28",
      endDate: "2026-12-15",
    });

    expect(sentQuery).toContain("displayName");
    expect(sentQuery).toContain("isRecurring");
    expect(sentVariables).toMatchObject({
      offset: 0,
      filters: {
        startDate: "2026-11-28",
        endDate: "2026-12-15",
      },
    });
    expect(txns).toEqual([
      {
        id: "txn-1",
        date: "2026-12-05",
        amount: -52.47,
        pending: false,
        isRecurring: true,
        accountId: "acc-1",
        accountName: "Chase Sapphire",
        merchantName: "WM SUPERCENTER #1234",
        categoryId: "cat-2",
        categoryName: "Sporting Goods",
        categoryGroupName: "Shopping",
        categoryGroupType: "expense",
        notes: "Existing memo",
        tags: [{ id: "tag-1", name: "Robin's note", color: "#4A90D9" }],
        needsReview: false,
      },
      {
        id: "txn-2",
        date: "2026-12-06",
        amount: -18.0,
        pending: true,
        isRecurring: false,
        accountId: null,
        accountName: null,
        merchantName: "",
        categoryId: null,
        categoryName: null,
        categoryGroupName: null,
        categoryGroupType: null,
        notes: "",
        tags: [],
        needsReview: true,
      },
    ]);
  });

  it("paginates through all transactions until a page returns fewer than pageSize", async () => {
    const allRaw = [1, 2, 3, 4, 5].map((n) => ({
      id: `txn-${n}`,
      date: "2026-12-05",
      amount: -10 * n,
      pending: false,
      notes: "",
      needsReview: false,
      merchant: { id: `m-${n}`, name: `Store ${n}` },
      category: { id: "cat-1", name: "Groceries" },
      tags: [],
    }));

    const offsetsSeen: number[] = [];
    const fakeFetch: typeof fetch = async (_input, init = {}) => {
      const body = JSON.parse(String(init.body)) as {
        variables: { offset: number; limit: number };
      };
      const { offset, limit } = body.variables;
      offsetsSeen.push(offset);
      return jsonResponse({
        data: {
          allTransactions: {
            totalCount: allRaw.length,
            results: allRaw.slice(offset, offset + limit),
          },
        },
      });
    };

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const txns = await client.getTransactions({
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      pageSize: 2,
    });

    expect(offsetsSeen).toEqual([0, 2, 4]);
    expect(txns.map((t) => t.id)).toEqual([
      "txn-1",
      "txn-2",
      "txn-3",
      "txn-4",
      "txn-5",
    ]);
  });

  it("fetches Monarch accounts and partitions active spending accounts vs other accounts", async () => {
    const fakeFetch: typeof fetch = async () =>
      jsonResponse({
        data: {
          accounts: [
            {
              id: "acc-visa",
              displayName: "Chase Sapphire",
              mask: "9955",
              isHidden: false,
              deactivatedAt: null,
              type: { name: "credit", display: "Credit Cards" },
              subtype: { name: "credit_card", display: "Credit Card" },
            },
            {
              id: "acc-checking",
              displayName: "Joint Checking (...1122)",
              mask: "1122",
              isHidden: false,
              deactivatedAt: null,
              type: { name: "depository", display: "Cash & Checking" },
              subtype: { name: "checking", display: "Checking" },
            },
            {
              id: "acc-401k",
              displayName: "Fidelity 401k",
              mask: "4400",
              isHidden: false,
              deactivatedAt: null,
              type: { name: "investment", display: "Investments" },
              subtype: { name: "401k", display: "401k" },
            },
            {
              id: "acc-hidden",
              displayName: "Hidden Card",
              mask: "0000",
              isHidden: true,
              deactivatedAt: null,
              type: { name: "credit", display: "Credit Cards" },
              subtype: null,
            },
            {
              id: "acc-closed",
              displayName: "Closed Card",
              mask: "8888",
              isHidden: false,
              deactivatedAt: "2025-01-01T00:00:00Z",
              type: { name: "credit", display: "Credit Cards" },
              subtype: null,
            },
          ],
        },
      });

    const client = createMonarchClient({
      token: "tok_valid",
      deviceUuid: "device-uuid-1234",
      fetch: fakeFetch,
    });

    const accounts = await client.getAccounts();
    const { spending, other } = partitionVisibleAccounts(accounts);

    expect(spending.map((a) => a.id)).toEqual(["acc-visa", "acc-checking"]);
    expect(other.map((a) => a.id)).toEqual(["acc-401k"]);
    expect(formatAccountDisplayName(spending[0]!)).toBe(
      "Chase Sapphire (...9955)"
    );
    expect(formatAccountDisplayName(spending[1]!)).toBe(
      "Joint Checking (...1122)"
    );
  });
});
