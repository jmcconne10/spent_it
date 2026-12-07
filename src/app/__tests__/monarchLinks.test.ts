import { describe, expect, it } from "vitest";
import {
  buildMonarchTransactionUrl,
  MONARCH_APP_URL,
  MONARCH_WEB_TRANSACTIONS_URL,
  openMonarchApp,
  openMonarchTransaction,
} from "../monarchLinks.ts";
import { partitionCandidateTransactions } from "../../matcher/candidates.ts";
import type { MonarchTransaction } from "../../monarch/types.ts";

function makeTxn(
  overrides: Partial<MonarchTransaction> = {}
): MonarchTransaction {
  return {
    id: "txn-1",
    date: "2026-12-06",
    amount: -50,
    pending: false,
    accountName: "Chase Sapphire",
    merchantName: "AMAZON",
    categoryId: "cat-1",
    categoryName: "Shopping",
    notes: "",
    tags: [],
    needsReview: false,
    ...overrides,
  };
}

describe("monarchLinks", () => {
  it("opens the native Monarch iOS app when monarchmoney:// is supported", async () => {
    const opened: string[] = [];
    const url = await openMonarchApp({
      canOpenURL: async (u) => u === MONARCH_APP_URL,
      openURL: async (u) => {
        opened.push(u);
      },
    });

    expect(url).toBe(MONARCH_APP_URL);
    expect(opened).toEqual([MONARCH_APP_URL]);
  });

  it("falls back to Monarch web transactions URL when native app scheme is unavailable", async () => {
    const opened: string[] = [];
    const url = await openMonarchApp({
      canOpenURL: async () => false,
      openURL: async (u) => {
        opened.push(u);
      },
    });

    expect(url).toBe(MONARCH_WEB_TRANSACTIONS_URL);
    expect(opened).toEqual([MONARCH_WEB_TRANSACTIONS_URL]);
  });

  it("opens the direct Monarch transaction URL for a specific transaction ID", async () => {
    const opened: string[] = [];
    const url = await openMonarchTransaction("261994546456985010", {
      canOpenURL: async () => true,
      openURL: async (u) => {
        opened.push(u);
      },
    });

    expect(url).toBe(buildMonarchTransactionUrl("261994546456985010"));
    expect(url).toBe("https://app.monarch.com/transactions/261994546456985010");
    expect(opened).toEqual([url]);
  });

  it("partitions tied candidates first in order and puts remaining window transactions into otherTransactions", () => {
    const txns = [
      makeTxn({ id: "txn-other", merchantName: "COSTCO", date: "2026-12-06" }),
      makeTxn({ id: "txn-b", merchantName: "AMZN MKTP US*2B", date: "2026-12-05" }),
      makeTxn({ id: "txn-a", merchantName: "AMAZON.COM*1A", date: "2026-12-06" }),
    ];

    const { possibleMatches, otherTransactions } =
      partitionCandidateTransactions({
        transactions: txns,
        tieCandidateIds: ["txn-a", "txn-b"],
        linkedTransactionId: "txn-a",
        store: "Amazon",
      });

    expect(possibleMatches.map((t) => t.id)).toEqual(["txn-a", "txn-b"]);
    expect(otherTransactions.map((t) => t.id)).toEqual(["txn-other"]);
  });
});
