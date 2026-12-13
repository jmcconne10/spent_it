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
  });
});
