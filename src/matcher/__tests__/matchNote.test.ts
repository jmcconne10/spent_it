import { describe, expect, it } from "vitest";
import type { MonarchTransaction } from "../../monarch/types.ts";
import { isPastMatchWindow, matchNote } from "../matchNote.ts";

function makeTxn(
  overrides: Partial<MonarchTransaction> = {}
): MonarchTransaction {
  return {
    id: "txn-1",
    date: "2026-12-06",
    amount: -52.47,
    pending: false,
    merchantName: "WM SUPERCENTER #1234",
    categoryId: "cat-uncat",
    notes: "",
    tags: [],
    needsReview: false,
    ...overrides,
  };
}

describe("matchNote", () => {
  it("matches bank merchant abbreviations via starter aliases and approximate amount", () => {
    const result = matchNote(
      {
        store: "Walmart",
        approximateAmount: 50,
        anchorDate: "2026-12-05",
      },
      [
        makeTxn({
          id: "txn-walmart",
          merchantName: "WM SUPERCENTER #4321",
          amount: -53.8,
          date: "2026-12-06",
        }),
        makeTxn({
          id: "txn-target",
          merchantName: "TARGET T-0891",
          amount: -50.0,
          date: "2026-12-05",
        }),
      ]
    );

    expect(result.status).toBe("matched");
    if (result.status === "matched") {
      expect(result.transaction.id).toBe("txn-walmart");
    }
  });

  it("ignores positive credits/refunds/income and transactions already tagged with a person note tag, while matching pending expense transactions", () => {
    const ignored = matchNote(
      {
        store: "Walmart",
        approximateAmount: 50,
        anchorDate: "2026-12-05",
      },
      [
        makeTxn({ id: "refund", pending: false, amount: 50 }),
        makeTxn({
          id: "claimed-by-joe",
          pending: false,
          amount: -50,
          tags: [{ id: "t1", name: "Joe's note", color: null }],
        }),
        makeTxn({
          id: "claimed-by-robin",
          pending: false,
          amount: -50,
          tags: [{ id: "t2", name: "Robin's note", color: null }],
        }),
      ]
    );

    expect(ignored).toEqual({ status: "no_match" });

    const pendingExpense = matchNote(
      {
        store: "Ticketmaster",
        approximateAmount: 336,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "pending-tm",
          merchantName: "Ticketmaster",
          pending: true,
          amount: -336,
          date: "2026-12-05",
        }),
      ]
    );
    expect(pendingExpense.status).toBe("matched");
    if (pendingExpense.status === "matched") {
      expect(pendingExpense.transaction.id).toBe("pending-tm");
    }
  });

  it("enforces the 7-days-back and 10-days-forward window inclusively around anchorDate", () => {
    const tooEarly = makeTxn({ id: "day-minus-8", date: "2026-11-27" });
    const earliestValid = makeTxn({ id: "day-minus-7", date: "2026-11-28" });
    const latestValid = makeTxn({ id: "day-plus-10", date: "2026-12-15" });
    const tooLate = makeTxn({ id: "day-plus-11", date: "2026-12-16" });

    expect(
      matchNote(
        { store: "Walmart", approximateAmount: 50, anchorDate: "2026-12-05" },
        [tooEarly, tooLate]
      )
    ).toEqual({ status: "no_match" });

    const backEdge = matchNote(
      { store: "Walmart", approximateAmount: 50, anchorDate: "2026-12-05" },
      [earliestValid]
    );
    expect(backEdge.status).toBe("matched");

    const forwardEdge = matchNote(
      { store: "Walmart", approximateAmount: 50, anchorDate: "2026-12-05" },
      [latestValid]
    );
    expect(forwardEdge.status).toBe("matched");
  });

  it("enforces ±20% or ±$5 amount tolerance (whichever is larger) and lets near-exact amounts beat off-amount charges at the same store", () => {
    // For $20 spoken: tolerance is max($4, $5) = $5 -> $24.50 passes, $26 fails, $14 fails
    const smallAmountPass = matchNote(
      { store: "Walmart", approximateAmount: 20, anchorDate: "2026-12-05" },
      [makeTxn({ id: "within-5", amount: -24.5 })]
    );
    expect(smallAmountPass.status).toBe("matched");

    const smallAmountHighFail = matchNote(
      { store: "Walmart", approximateAmount: 20, anchorDate: "2026-12-05" },
      [makeTxn({ id: "over-5", amount: -26.0 })]
    );
    expect(smallAmountHighFail.status).toBe("no_match");

    const smallAmountLowFail = matchNote(
      { store: "Walmart", approximateAmount: 20, anchorDate: "2026-12-05" },
      [makeTxn({ id: "under-5", amount: -14.0 })]
    );
    expect(smallAmountLowFail.status).toBe("no_match");

    // For $30 spoken: tolerance is max($6, $5) = $6 -> $35.50 passes, $22 fails, $16 fails
    const midAmountPass = matchNote(
      { store: "Walmart", approximateAmount: 30, anchorDate: "2026-12-05" },
      [makeTxn({ id: "within-6", amount: -35.5 })]
    );
    expect(midAmountPass.status).toBe("matched");

    const midAmountFail = matchNote(
      { store: "Walmart", approximateAmount: 30, anchorDate: "2026-12-05" },
      [makeTxn({ id: "far-from-30", amount: -22.0 })]
    );
    expect(midAmountFail.status).toBe("no_match");

    // For $100 spoken: tolerance is max($20, $5) = $20 -> $119 passes, $121 fails
    const largeAmountPass = matchNote(
      { store: "Walmart", approximateAmount: 100, anchorDate: "2026-12-05" },
      [makeTxn({ id: "within-20pct", amount: -119.0 })]
    );
    expect(largeAmountPass.status).toBe("matched");

    const largeAmountFail = matchNote(
      { store: "Walmart", approximateAmount: 100, anchorDate: "2026-12-05" },
      [makeTxn({ id: "over-20pct", amount: -121.0 })]
    );
    expect(largeAmountFail.status).toBe("no_match");

    // Same store: near-exact $30.12 (2 days later) cleanly beats $24.50 (same day) without tying
    const prefersExactAmount = matchNote(
      { store: "Target", approximateAmount: 30, anchorDate: "2026-12-05" },
      [
        makeTxn({
          id: "txn-off-amount",
          merchantName: "TARGET T-1234",
          amount: -24.5,
          date: "2026-12-05",
        }),
        makeTxn({
          id: "txn-exact-amount",
          merchantName: "TARGET T-1234",
          amount: -30.12,
          date: "2026-12-07",
        }),
      ]
    );
    expect(prefersExactAmount.status).toBe("matched");
    if (prefersExactAmount.status === "matched") {
      expect(prefersExactAmount.transaction.id).toBe("txn-exact-amount");
    }
  });

  it("matches confidently when amount is omitted and only one store charge exists, or flags a tie when multiple exist", () => {
    const single = matchNote(
      { store: "Target", approximateAmount: null, anchorDate: "2026-12-05" },
      [makeTxn({ id: "t-1", merchantName: "TARGET T-1234", amount: -34.12 })]
    );
    expect(single.status).toBe("matched");

    const multiple = matchNote(
      { store: "Target", approximateAmount: null, anchorDate: "2026-12-05" },
      [
        makeTxn({
          id: "t-1",
          merchantName: "TARGET T-1234",
          amount: -34.12,
          date: "2026-12-05",
        }),
        makeTxn({
          id: "t-2",
          merchantName: "TARGET T-1234",
          amount: -19.5,
          date: "2026-12-07",
        }),
      ]
    );
    expect(multiple.status).toBe("tie");
    if (multiple.status === "tie") {
      expect(multiple.bestGuess.id).toBe("t-1");
      expect(multiple.candidates.map((c) => c.id)).toEqual(["t-1", "t-2"]);
    }
  });

  it("flags a tie when two candidates at the same store have nearly identical scores", () => {
    const result = matchNote(
      { store: "Amazon", approximateAmount: 50, anchorDate: "2026-12-05" },
      [
        makeTxn({
          id: "amz-1",
          merchantName: "AMZN MKTP US*1A2B",
          amount: -49.5,
          date: "2026-12-06",
        }),
        makeTxn({
          id: "amz-2",
          merchantName: "AMAZON.COM*9Z8Y",
          amount: -50.8,
          date: "2026-12-06",
        }),
      ]
    );

    expect(result.status).toBe("tie");
    if (result.status === "tie") {
      expect(result.bestGuess.id).toBe("amz-1");
      expect(result.candidates).toHaveLength(2);
    }
  });

  it("checks whether a note has exceeded the 10-day match window for Never matched", () => {
    expect(isPastMatchWindow("2026-12-05", "2026-12-15")).toBe(false);
    expect(isPastMatchWindow("2026-12-05", "2026-12-16")).toBe(true);
  });

  it("matches processor/gateway prefix patterns like TM *TICKETMASTER and unknown PREFIX *MERCHANT", () => {
    const tmResult = matchNote(
      {
        store: "Ticketmaster",
        approximateAmount: 336,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "txn-tm",
          merchantName: "TM *TICKETMASTER",
          amount: -336.0,
          date: "2026-12-05",
        }),
      ]
    );
    expect(tmResult.status).toBe("matched");
    if (tmResult.status === "matched") {
      expect(tmResult.transaction.id).toBe("txn-tm");
    }

    const unknownPrefixResult = matchNote(
      {
        store: "Starbucks",
        approximateAmount: 8,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "txn-sbux",
          merchantName: "XYZ *STARBUCKS",
          amount: -7.85,
          date: "2026-12-06",
        }),
      ]
    );
    expect(unknownPrefixResult.status).toBe("matched");
  });

  it("matches a partially abbreviated vendor name when the amount is nearly exact, while rejecting unrelated vendors", () => {
    const partialMatch = matchNote(
      {
        store: "Ticketmaster",
        approximateAmount: 336,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "txn-abbrev",
          merchantName: "TICKETMSTR LIVE EVENTS",
          amount: -336.0,
          date: "2026-12-06",
        }),
      ]
    );
    expect(partialMatch.status).toBe("matched");

    // Same abbreviated merchant should not match if amount is well off (within 25% but not near-exact)
    const partialFarAmount = matchNote(
      {
        store: "Ticketmaster",
        approximateAmount: 336,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "txn-abbrev-far",
          merchantName: "TICKETMSTR LIVE EVENTS",
          amount: -380.0,
          date: "2026-12-06",
        }),
      ]
    );
    expect(partialFarAmount).toEqual({ status: "no_match" });

    const unrelatedSameAmount = matchNote(
      {
        store: "Ticketmaster",
        approximateAmount: 336,
        anchorDate: "2026-12-06",
      },
      [
        makeTxn({
          id: "txn-unrelated",
          merchantName: "COSTCO WHOLESALE",
          amount: -336.0,
          date: "2026-12-06",
        }),
      ]
    );
    expect(unrelatedSameAmount).toEqual({ status: "no_match" });
  });

  it("skips transaction IDs listed in excludedTransactionIds", () => {
    const result = matchNote(
      {
        store: "Walmart",
        approximateAmount: 50,
        anchorDate: "2026-12-06",
        excludedTransactionIds: ["txn-wrong"],
      },
      [
        makeTxn({
          id: "txn-wrong",
          merchantName: "WM SUPERCENTER",
          amount: -50.0,
          date: "2026-12-06",
        }),
        makeTxn({
          id: "txn-right",
          merchantName: "WM SUPERCENTER",
          amount: -51.25,
          date: "2026-12-05",
        }),
      ]
    );
    expect(result.status).toBe("matched");
    if (result.status === "matched") {
      expect(result.transaction.id).toBe("txn-right");
    }

    const noOtherMatch = matchNote(
      {
        store: "Walmart",
        approximateAmount: 50,
        anchorDate: "2026-12-06",
        excludedTransactionIds: ["txn-wrong"],
      },
      [
        makeTxn({
          id: "txn-wrong",
          merchantName: "WM SUPERCENTER",
          amount: -50.0,
          date: "2026-12-06",
        }),
      ]
    );
    expect(noOtherMatch).toEqual({ status: "no_match" });
  });

  it("skips transactions from excludedAccountIds so solo cards on another spouse's account never match or cause ties", () => {
    const robinAmazon = makeTxn({
      id: "txn-robin-amz",
      accountId: "acc-robin-amazon",
      accountName: "Robin Amazon Visa",
      merchantName: "AMZN MKTP US*1A2B",
      amount: -48.0,
      date: "2026-12-06",
    });
    const joeAmazon = makeTxn({
      id: "txn-joe-amz",
      accountId: "acc-joe-amazon",
      accountName: "Joe Amazon Visa",
      merchantName: "AMAZON.COM*9Z8Y",
      amount: -48.25,
      date: "2026-12-06",
    });

    // Without exclusion, two identical Amazon charges tie; with Robin's card excluded, Joe's matches cleanly
    const result = matchNote(
      {
        store: "Amazon",
        approximateAmount: 48,
        anchorDate: "2026-12-06",
        excludedAccountIds: ["acc-robin-amazon"],
      },
      [robinAmazon, joeAmazon]
    );
    expect(result.status).toBe("matched");
    if (result.status === "matched") {
      expect(result.transaction.id).toBe("txn-joe-amz");
    }

    // When only the excluded account has a matching transaction, returns no_match
    const onlyExcluded = matchNote(
      {
        store: "Amazon",
        approximateAmount: 48,
        anchorDate: "2026-12-06",
        excludedAccountIds: ["acc-robin-amazon"],
      },
      [robinAmazon]
    );
    expect(onlyExcluded).toEqual({ status: "no_match" });
  });

  it("skips pending transactions when requirePosted is true (for split notes)", () => {
    const pendingWalmart = makeTxn({
      id: "txn-pending",
      merchantName: "WALMART SUPERCENTER",
      amount: -102.5,
      date: "2026-12-06",
      pending: true,
    });
    const postedWalmart = makeTxn({
      id: "txn-posted",
      merchantName: "WALMART SUPERCENTER",
      amount: -102.5,
      date: "2026-12-07",
      pending: false,
    });

    const whilePending = matchNote(
      {
        store: "Walmart",
        approximateAmount: 100,
        anchorDate: "2026-12-06",
        requirePosted: true,
      },
      [pendingWalmart]
    );
    expect(whilePending).toEqual({ status: "no_match" });

    const oncePosted = matchNote(
      {
        store: "Walmart",
        approximateAmount: 100,
        anchorDate: "2026-12-06",
        requirePosted: true,
      },
      [pendingWalmart, postedWalmart]
    );
    expect(oncePosted.status).toBe("matched");
    if (oncePosted.status === "matched") {
      expect(oncePosted.transaction.id).toBe("txn-posted");
    }
  });

  it("skips transactions that are already split children (isSplitTransaction)", () => {
    const alreadySplit = makeTxn({
      id: "txn-split-child",
      merchantName: "WALMART",
      amount: -40.0,
      date: "2026-12-06",
      isSplitTransaction: true,
    });

    const result = matchNote(
      {
        store: "Walmart",
        approximateAmount: 40,
        anchorDate: "2026-12-06",
      },
      [alreadySplit]
    );
    expect(result).toEqual({ status: "no_match" });
  });
});
