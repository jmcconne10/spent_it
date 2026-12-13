import { isSplitParts } from "../matcher/splitMath.ts";
import type { ParsedPurchasePart } from "../parser/types.ts";

export type SplitRowMode = "amount" | "percentage" | "rest";

export interface SplitDraftRow {
  key: string;
  categoryId: string;
  mode: SplitRowMode;
  valueText: string;
  description: string;
}

export type ParseSplitDraftResult =
  | { ok: true; parts: ParsedPurchasePart[] }
  | { ok: false; error: string };

let nextDraftRowSeq = 1;

export function makeSplitDraftKey(): string {
  const key = `split-row-${nextDraftRowSeq}`;
  nextDraftRowSeq += 1;
  return key;
}

export function partsToSplitDraft(
  parts: ReadonlyArray<ParsedPurchasePart>,
  fallbackCategoryId: string
): SplitDraftRow[] {
  if (parts.length === 0) {
    return [
      {
        key: makeSplitDraftKey(),
        categoryId: fallbackCategoryId,
        mode: "amount",
        valueText: "",
        description: "",
      },
      {
        key: makeSplitDraftKey(),
        categoryId: "",
        mode: "rest",
        valueText: "",
        description: "",
      },
    ];
  }

  return parts.map((part) => {
    if (typeof part.percentage === "number" && part.percentage > 0) {
      return {
        key: makeSplitDraftKey(),
        categoryId: part.categoryId,
        mode: "percentage",
        valueText: String(part.percentage),
        description: part.description,
      };
    }
    if (typeof part.amount === "number" && part.amount > 0) {
      return {
        key: makeSplitDraftKey(),
        categoryId: part.categoryId,
        mode: "amount",
        valueText: String(part.amount),
        description: part.description,
      };
    }
    return {
      key: makeSplitDraftKey(),
      categoryId: part.categoryId,
      mode: "rest",
      valueText: "",
      description: part.description,
    };
  });
}

export function parseSplitDraft(
  rows: ReadonlyArray<SplitDraftRow>
): ParseSplitDraftResult {
  if (rows.length < 2) {
    return {
      ok: false,
      error: "A split needs at least 2 lines.",
    };
  }

  const parts: ParsedPurchasePart[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const lineNum = i + 1;
    if (!row.categoryId.trim()) {
      return {
        ok: false,
        error: `Pick a category for split line ${lineNum}.`,
      };
    }

    const description = row.description.trim();

    if (row.mode === "amount") {
      const trimmed = row.valueText.trim();
      const parsed = /^\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
      if (!trimmed || !Number.isFinite(parsed) || parsed <= 0) {
        return {
          ok: false,
          error: `Enter a positive dollar amount for split line ${lineNum}.`,
        };
      }
      parts.push({
        categoryId: row.categoryId,
        amount: parsed,
        description,
      });
    } else if (row.mode === "percentage") {
      const trimmed = row.valueText.trim();
      const parsed = /^\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
      if (!trimmed || !Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
        return {
          ok: false,
          error: `Enter a percentage between 1 and 100 for split line ${lineNum}.`,
        };
      }
      parts.push({
        categoryId: row.categoryId,
        amount: null,
        percentage: parsed,
        description,
      });
    } else {
      parts.push({
        categoryId: row.categoryId,
        amount: null,
        description,
      });
    }
  }

  if (!isSplitParts(parts)) {
    return {
      ok: false,
      error: "Enter a dollar amount or % on at least one split line.",
    };
  }

  return { ok: true, parts };
}
