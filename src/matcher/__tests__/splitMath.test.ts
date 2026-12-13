import { describe, expect, it } from "vitest";
import { computeSplitPlan, isSplitParts } from "../splitMath.ts";

describe("isSplitParts", () => {
  it("returns false for a single-part purchase", () => {
    expect(
      isSplitParts([{ categoryId: "cat_groc", amount: 50, description: "Groceries" }])
    ).toBe(false);
  });

  it("returns false when multiple parts have no dollar amounts or percentages", () => {
    expect(
      isSplitParts([
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
        { categoryId: "cat_pers", amount: null, description: "Shampoo" },
      ])
    ).toBe(false);
  });

  it("returns true when multiple parts include a fixed dollar amount and remainder", () => {
    expect(
      isSplitParts([
        { categoryId: "cat_cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
      ])
    ).toBe(true);
  });

  it("returns true when multiple parts include percentages", () => {
    expect(
      isSplitParts([
        {
          categoryId: "cat_groc",
          amount: null,
          percentage: 50,
          description: "Groceries",
        },
        {
          categoryId: "cat_home",
          amount: null,
          percentage: 50,
          description: "Household",
        },
      ])
    ).toBe(true);
  });
});

describe("computeSplitPlan", () => {
  it("keeps fixed dollar part exact and assigns exact remainder to 'the rest'", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "cat_cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
      ],
      actualAmount: -104.37,
      approximateTotal: 100,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.splits).toEqual([
      { partIndex: 0, categoryId: "cat_cloth", amount: -40, description: "Clothing" },
      { partIndex: 1, categoryId: "cat_groc", amount: -64.37, description: "Groceries" },
    ]);
  });

  it("supports 3-way split with two fixed parts and one remainder", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "cat_cloth", amount: 30, description: "Clothing" },
        { categoryId: "cat_pet", amount: 20, description: "Dog food" },
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
      ],
      actualAmount: -147.82,
      approximateTotal: 150,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.splits.map((s) => s.amount)).toEqual([-30, -20, -97.82]);
  });

  it("scales proportionally when fixed amount exceeds actual charge and a spoken total was given", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "cat_cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
      ],
      actualAmount: -38.0,
      approximateTotal: 100,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 40/100 of 38.00 = 15.20, 60/100 of 38.00 = 22.80
    expect(result.splits.map((s) => s.amount)).toEqual([-15.2, -22.8]);
  });

  it("fails cleanly (for Needs Review) when fixed amount exceeds actual charge and no spoken total was given", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "cat_cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat_groc", amount: null, description: "Groceries" },
      ],
      actualAmount: -38.0,
      approximateTotal: null,
    });

    expect(result.ok).toBe(false);
  });

  it("scales proportionally when all parts have rough dollar amounts", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "cat_cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat_groc", amount: 60, description: "Groceries" },
      ],
      actualAmount: -104.37,
      approximateTotal: 100,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.splits.map((s) => s.amount)).toEqual([-41.75, -62.62]);
  });

  it("applies percentages directly and places any 1-cent rounding remainder on the largest part", () => {
    const result = computeSplitPlan({
      parts: [
        {
          categoryId: "cat_cloth",
          amount: null,
          percentage: 30,
          description: "Clothing",
        },
        {
          categoryId: "cat_groc",
          amount: null,
          percentage: null,
          description: "Groceries",
        },
      ],
      actualAmount: -100.01,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 30% of 100.01 = 30.003 -> 30.00; 70% = 70.007 -> 70.01; sum = 100.01
    expect(result.splits.map((s) => s.amount)).toEqual([-30, -70.01]);
  });

  it("handles equal 3-way percentage splits to the exact cent", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "c1", amount: null, percentage: 33.33, description: "A" },
        { categoryId: "c2", amount: null, percentage: 33.33, description: "B" },
        { categoryId: "c3", amount: null, percentage: 33.34, description: "C" },
      ],
      actualAmount: -100.0,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sumCents = result.splits.reduce(
      (sum, s) => sum + Math.round(s.amount * 100),
      0
    );
    expect(sumCents).toBe(-10000);
    expect(result.splits.map((s) => s.amount)).toEqual([-33.33, -33.33, -33.34]);
  });

  it("fails when percentages plus a remainder part reach or exceed 100%", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "c1", amount: null, percentage: 100, description: "A" },
        { categoryId: "c2", amount: null, percentage: null, description: "B" },
      ],
      actualAmount: -50.0,
    });

    expect(result.ok).toBe(false);
  });

  it("rejects all-percentage splits that do not sum close to 100%", () => {
    const under = computeSplitPlan({
      parts: [
        { categoryId: "c1", amount: null, percentage: 30, description: "A" },
        { categoryId: "c2", amount: null, percentage: 30, description: "B" },
      ],
      actualAmount: -100.0,
    });
    expect(under.ok).toBe(false);

    const over = computeSplitPlan({
      parts: [
        { categoryId: "c1", amount: null, percentage: 80, description: "A" },
        { categoryId: "c2", amount: null, percentage: 40, description: "B" },
      ],
      actualAmount: -100.0,
    });
    expect(over.ok).toBe(false);
  });

  it("handles skewed small-cent proportional allocations without dropping any share below 1 cent", () => {
    const result = computeSplitPlan({
      parts: [
        { categoryId: "c1", amount: 2, description: "A" },
        { categoryId: "c2", amount: 2, description: "B" },
        { categoryId: "c3", amount: 0.1, description: "C" },
        { categoryId: "c4", amount: 0.1, description: "D" },
        { categoryId: "c5", amount: 0.1, description: "E" },
      ],
      actualAmount: -0.05,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.splits.map((s) => s.amount)).toEqual([
      -0.01, -0.01, -0.01, -0.01, -0.01,
    ]);
  });
});
