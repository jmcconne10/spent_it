import { describe, expect, it } from "vitest";
import { createDemoRuntime, parseDemoNote } from "../demoMode.ts";

describe("demoMode", () => {
  it("seeds realistic current-month accounts, categories, transactions, and notes completely offline", async () => {
    const demo = await createDemoRuntime(new Date("2026-12-13T15:00:00Z"));
    const [accounts, categories, notes] = await Promise.all([
      demo.monarch.getAccounts(),
      demo.monarch.getCategories(),
      demo.repo.listAll(),
    ]);

    expect(accounts.length).toBeGreaterThanOrEqual(2);
    expect(categories.length).toBeGreaterThanOrEqual(5);
    expect(notes.length).toBeGreaterThanOrEqual(2);
    expect(notes.some((n) => n.status === "matched")).toBe(true);
    expect(notes.some((n) => n.status === "matched_tie")).toBe(true);
  });

  it("parses and splits a spoken Walmart split note end-to-end against the seeded posted Walmart transaction", async () => {
    const demo = await createDemoRuntime(new Date("2026-12-13T15:00:00Z"));

    await demo.repo.createRawNote({
      id: "demo-user-split",
      rawText:
        "Spent about $100 at Walmart, $40 to clothing and the rest to groceries",
      capturedAt: "2026-12-13T15:00:00Z",
    });

    const result = await demo.sync.runSync({ now: "2026-12-13T15:01:00Z" });
    expect(result.ok).toBe(true);
    expect(result.matchedCount).toBeGreaterThanOrEqual(1);

    const saved = (await demo.repo.getById("demo-user-split"))!;
    expect(saved.status).toBe("matched");
    expect(saved.claim?.appliedSplits).toHaveLength(2);
    expect(saved.claim?.appliedSplits?.map((s) => s.amount)).toEqual([
      -40, -64.37,
    ]);
  });

  it("parses percentage/half splits and single-category notes deterministically", async () => {
    const categories = [
      { id: "demo-cat-groceries", name: "Groceries", groupName: "Food & Dining" },
      { id: "demo-cat-clothing", name: "Clothing", groupName: "Shopping" },
      { id: "demo-cat-dining", name: "Restaurants & Bars", groupName: "Food & Dining" },
    ];

    const halfSplit = parseDemoNote({
      rawText: "Split $80 at Target half clothing and half groceries",
      capturedAt: "2026-12-13T15:00:00Z",
      categories,
      baseCategoryGuide: "",
    });
    expect(halfSplit.status).toBe("parsed");
    if (halfSplit.status === "parsed") {
      expect(halfSplit.purchase.store).toBe("Target");
      expect(halfSplit.purchase.approximateAmount).toBe(80);
      expect(halfSplit.purchase.parts).toHaveLength(2);
      expect(halfSplit.purchase.parts[0]?.percentage).toBe(50);
      expect(halfSplit.purchase.parts[1]?.percentage).toBe(50);
    }

    const single = parseDemoNote({
      rawText: "Spent $18 at Chipotle on lunch",
      capturedAt: "2026-12-13T15:00:00Z",
      categories,
      baseCategoryGuide: "",
    });
    expect(single.status).toBe("parsed");
    if (single.status === "parsed") {
      expect(single.purchase.store).toBe("Chipotle");
      expect(single.purchase.approximateAmount).toBe(18);
      expect(single.purchase.primaryCategoryId).toBe("demo-cat-dining");
    }

    // Supports comma before "rest" (matching WelcomeScreen example)
    const commaSplit = parseDemoNote({
      rawText: "Walmart $100, $40 clothing, rest groceries",
      capturedAt: "2026-12-13T15:00:00Z",
      categories,
      baseCategoryGuide: "",
    });
    expect(commaSplit.status).toBe("parsed");
    if (commaSplit.status === "parsed") {
      expect(commaSplit.purchase.parts).toHaveLength(2);
      expect(commaSplit.purchase.parts[0]?.amount).toBe(40);
      expect(commaSplit.purchase.parts[1]?.amount).toBeNull();
    }

    // Word-boundary keyword match: "vacation" or "education" must not match "cat" -> Pets
    const noCatFalsePositive = parseDemoNote({
      rawText: "Spent $25 at Bookstore for education supplies",
      capturedAt: "2026-12-13T15:00:00Z",
      categories: [
        ...categories,
        { id: "demo-cat-pets", name: "Pets", groupName: "Home" },
        { id: "demo-cat-shopping", name: "Shopping", groupName: "Shopping" },
      ],
      baseCategoryGuide: "",
    });
    expect(noCatFalsePositive.status).toBe("parsed");
    if (noCatFalsePositive.status === "parsed") {
      expect(noCatFalsePositive.purchase.primaryCategoryId).not.toBe(
        "demo-cat-pets"
      );
    }
  });

  it("filters Demo Mode getTransactions by startDate/endDate and keeps seeded dates in the current month on day 1", async () => {
    const dayOne = new Date("2026-12-01T12:00:00Z");
    const demo = await createDemoRuntime(dayOne);

    const decTxns = await demo.monarch.getTransactions({
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    });
    expect(decTxns.length).toBeGreaterThanOrEqual(5);
    expect(decTxns.every((t) => t.date.startsWith("2026-12-"))).toBe(true);

    const novTxns = await demo.monarch.getTransactions({
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    expect(novTxns).toEqual([]);
  });
});
