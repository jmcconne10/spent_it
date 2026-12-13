import { describe, expect, it } from "vitest";
import { parseSplitDraft, partsToSplitDraft } from "../splitDraft.ts";

describe("splitDraft", () => {
  it("converts fixed + remainder and percentage parts into editable draft rows", () => {
    const rows = partsToSplitDraft(
      [
        { categoryId: "cat-cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat-groc", amount: null, description: "Groceries" },
      ],
      "cat-groc"
    );

    expect(rows.map(({ key: _k, ...rest }) => rest)).toEqual([
      {
        categoryId: "cat-cloth",
        mode: "amount",
        valueText: "40",
        description: "Clothing",
      },
      {
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);

    const pctRows = partsToSplitDraft(
      [
        {
          categoryId: "cat-cloth",
          amount: null,
          percentage: 30,
          description: "Clothing",
        },
        { categoryId: "cat-groc", amount: null, description: "Groceries" },
      ],
      "cat-groc"
    );
    expect(pctRows[0]?.mode).toBe("percentage");
    expect(pctRows[0]?.valueText).toBe("30");
    expect(pctRows[1]?.mode).toBe("rest");
  });

  it("validates split drafts back into ParsedPurchasePart[] and rejects missing breakdowns or invalid values", () => {
    const valid = parseSplitDraft([
      {
        key: "r1",
        categoryId: "cat-cloth",
        mode: "amount",
        valueText: "40",
        description: "Clothing",
      },
      {
        key: "r2",
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);
    expect(valid).toEqual({
      ok: true,
      parts: [
        { categoryId: "cat-cloth", amount: 40, description: "Clothing" },
        { categoryId: "cat-groc", amount: null, description: "Groceries" },
      ],
    });

    const allRest = parseSplitDraft([
      {
        key: "r1",
        categoryId: "cat-cloth",
        mode: "rest",
        valueText: "",
        description: "Clothing",
      },
      {
        key: "r2",
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);
    expect(allRest.ok).toBe(false);

    const missingCategory = parseSplitDraft([
      {
        key: "r1",
        categoryId: "",
        mode: "amount",
        valueText: "40",
        description: "Clothing",
      },
      {
        key: "r2",
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);
    expect(missingCategory.ok).toBe(false);

    const invalidPct = parseSplitDraft([
      {
        key: "r1",
        categoryId: "cat-cloth",
        mode: "percentage",
        valueText: "120",
        description: "Clothing",
      },
      {
        key: "r2",
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);
    expect(invalidPct.ok).toBe(false);

    const trailingJunk = parseSplitDraft([
      {
        key: "r1",
        categoryId: "cat-cloth",
        mode: "amount",
        valueText: "40abc",
        description: "Clothing",
      },
      {
        key: "r2",
        categoryId: "cat-groc",
        mode: "rest",
        valueText: "",
        description: "Groceries",
      },
    ]);
    expect(trailingJunk.ok).toBe(false);
  });
});
