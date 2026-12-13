import type { MonarchCategory } from "../monarch/types.ts";
import { detectExplicitCategory } from "./explicitCategory.ts";
import type {
  ParsedPurchasePart,
  ParseResult,
  ParserEngine,
} from "./types.ts";

export interface ValidateParsedPurchaseParams {
  rawModelOutput: unknown;
  rawText?: string;
  capturedAt: string;
  categories: MonarchCategory[];
  engine: ParserEngine;
}

export function validateParsedPurchase(
  params: ValidateParsedPurchaseParams
): ParseResult {
  const { capturedAt, categories, engine } = params;

  const parsedObject = coerceToObject(params.rawModelOutput);
  if (!parsedObject) {
    return {
      status: "needs_review",
      reason: "Parser output was not a valid JSON object.",
      engine,
    };
  }

  const store =
    typeof parsedObject.store === "string" ? parsedObject.store.trim() : "";
  if (!store) {
    return {
      status: "needs_review",
      reason: "Could not identify a store name.",
      engine,
    };
  }

  const approximateAmount = parseOptionalPositiveAmount(
    parsedObject.approximateAmount
  );
  if (approximateAmount === "invalid") {
    return {
      status: "needs_review",
      reason: "Approximate amount was invalid.",
      engine,
    };
  }

  const purchasedAt = parseDateOrFallback(parsedObject.purchasedAt, capturedAt);

  if (!Array.isArray(parsedObject.parts) || parsedObject.parts.length === 0) {
    return {
      status: "needs_review",
      reason: "Parser did not identify any purchase categories.",
      engine,
    };
  }

  const validCategoryIds = new Set(categories.map((c) => c.id));
  const categoryIdByLowerName = new Map(
    categories.map((c) => [c.name.trim().toLowerCase(), c.id])
  );
  const explicitCategory = params.rawText
    ? detectExplicitCategory(params.rawText, categories)
    : null;
  const parts: ParsedPurchasePart[] = [];

  for (const rawPart of parsedObject.parts) {
    if (!rawPart || typeof rawPart !== "object" || Array.isArray(rawPart)) {
      return {
        status: "needs_review",
        reason: "Parser returned a malformed purchase part.",
        engine,
      };
    }

    const partObj = rawPart as Record<string, unknown>;
    const rawCategory =
      typeof partObj.categoryName === "string" && partObj.categoryName.trim()
        ? partObj.categoryName.trim()
        : typeof partObj.categoryId === "string"
          ? partObj.categoryId.trim()
          : "";
    const resolvedCategoryId = resolveCategoryId(
      rawCategory,
      validCategoryIds,
      categoryIdByLowerName
    );
    const categoryId =
      resolvedCategoryId ??
      (parsedObject.parts.length === 1 && explicitCategory
        ? explicitCategory.id
        : null);
    if (!categoryId) {
      return {
        status: "needs_review",
        reason: `Unrecognized Monarch category: "${rawCategory}".`,
        engine,
      };
    }

    const partAmount = parseOptionalPositiveAmount(partObj.amount);
    if (partAmount === "invalid") {
      return {
        status: "needs_review",
        reason: "Purchase part amount was invalid.",
        engine,
      };
    }

    const partPercentage = parseOptionalPercentage(partObj.percentage);
    if (partPercentage === "invalid") {
      return {
        status: "needs_review",
        reason: "Purchase part percentage was invalid.",
        engine,
      };
    }

    const description =
      typeof partObj.description === "string" ? partObj.description.trim() : "";

    const part: ParsedPurchasePart = {
      categoryId,
      amount: partAmount,
      description,
    };
    if (partPercentage !== null) {
      part.percentage = partPercentage;
    }
    parts.push(part);
  }

  const primaryPart = selectPrimaryPart(parts, approximateAmount);
  let primaryCategoryId = primaryPart.categoryId;

  if (explicitCategory && primaryCategoryId !== explicitCategory.id) {
    if (parts.length === 1) {
      primaryCategoryId = explicitCategory.id;
      primaryPart.categoryId = explicitCategory.id;
    } else if (!parts.some((p) => p.categoryId === explicitCategory.id)) {
      primaryCategoryId = explicitCategory.id;
    }
  }

  const rawNote =
    typeof parsedObject.conciseNote === "string"
      ? parsedObject.conciseNote.trim()
      : "";
  const conciseNote = rawNote || buildFallbackConciseNote(parts, primaryPart);

  return {
    status: "parsed",
    engine,
    purchase: {
      store,
      approximateAmount,
      purchasedAt,
      parts,
      primaryCategoryId,
      conciseNote,
    },
  };
}

function resolveCategoryId(
  rawCategory: string,
  validCategoryIds: Set<string>,
  categoryIdByLowerName: Map<string, string>
): string | null {
  if (!rawCategory) {
    return null;
  }
  if (validCategoryIds.has(rawCategory)) {
    return rawCategory;
  }
  const lower = rawCategory.toLowerCase();
  const exactNameMatch = categoryIdByLowerName.get(lower);
  if (exactNameMatch) {
    return exactNameMatch;
  }
  // Handle models echoing "- Groceries (Food & Dining)" with the parenthetical group
  const withoutGroup = lower.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return categoryIdByLowerName.get(withoutGroup) ?? null;
}

function coerceToObject(raw: unknown): Record<string, unknown> | null {
  let candidate: unknown = raw;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }
  return candidate as Record<string, unknown>;
}

function parseOptionalPositiveAmount(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "invalid";
  }
  return value;
}

function parseOptionalPercentage(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 100
  ) {
    return "invalid";
  }
  return value;
}

function parseDateOrFallback(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }
  if (Number.isNaN(Date.parse(trimmed))) {
    return fallback;
  }
  return trimmed;
}

function selectPrimaryPart(
  parts: ParsedPurchasePart[],
  approximateAmount: number | null
): ParsedPurchasePart {
  const hasAnyPct = parts.some(
    (p) => typeof p.percentage === "number" && p.percentage > 0
  );
  if (hasAnyPct) {
    const usedPct = parts.reduce(
      (sum, p) => sum + (typeof p.percentage === "number" ? p.percentage : 0),
      0
    );
    const remCount = parts.filter((p) => p.percentage == null).length;
    const remEach = remCount > 0 ? Math.max(0, (100 - usedPct) / remCount) : 0;
    let primary = parts[0]!;
    let highest = primary.percentage ?? remEach;
    for (const part of parts.slice(1)) {
      const share = part.percentage ?? remEach;
      if (share > highest) {
        primary = part;
        highest = share;
      }
    }
    return primary;
  }

  const fixedSum = parts.reduce(
    (sum, p) => sum + (p.amount !== null ? p.amount : 0),
    0
  );
  const remCount = parts.filter((p) => p.amount === null).length;
  const impliedRemEach =
    remCount > 0 && approximateAmount !== null && approximateAmount > fixedSum
      ? (approximateAmount - fixedSum) / remCount
      : -1;

  let primary = parts[0]!;
  let highestAmount = primary.amount ?? impliedRemEach;

  for (const part of parts.slice(1)) {
    const effective = part.amount ?? impliedRemEach;
    if (effective > highestAmount) {
      primary = part;
      highestAmount = effective;
    }
  }
  return primary;
}

function buildFallbackConciseNote(
  parts: ParsedPurchasePart[],
  primary: ParsedPurchasePart
): string {
  const mainLabel = primary.description || "Purchase";
  const others = parts.filter((part) => part !== primary);
  if (others.length === 0) {
    return mainLabel;
  }

  const extras = others
    .map((part) => {
      const amountPrefix = part.amount !== null ? `~$${part.amount} ` : "";
      return `${amountPrefix}${part.description || "other item"}`.trim();
    })
    .join(", ");

  return `${mainLabel}; also ${extras}`;
}
