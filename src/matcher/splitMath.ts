import type { ParsedPurchasePart } from "../parser/types.ts";

export interface PlannedSplitLine {
  partIndex: number;
  categoryId: string;
  amount: number;
  description: string;
}

export type SplitPlanResult =
  | { ok: true; splits: PlannedSplitLine[] }
  | { ok: false; reason: string };

export interface ComputeSplitPlanInput {
  parts: ReadonlyArray<ParsedPurchasePart>;
  actualAmount: number;
  approximateTotal?: number | null;
}

function hasPositiveAmount(part: ParsedPurchasePart): boolean {
  return (
    typeof part.amount === "number" &&
    Number.isFinite(part.amount) &&
    part.amount > 0
  );
}

function hasPositivePercentage(part: ParsedPurchasePart): boolean {
  return (
    typeof part.percentage === "number" &&
    Number.isFinite(part.percentage) &&
    part.percentage > 0
  );
}

/**
 * Returns true only when a note has 2+ parts AND includes an explicit breakdown
 * (dollar amounts or percentages/fractions). Casual multi-item mentions without
 * amounts or percentages remain single-category transactions.
 */
export function isSplitParts(
  parts: ReadonlyArray<ParsedPurchasePart> | null | undefined
): boolean {
  if (!parts || parts.length < 2) {
    return false;
  }
  return parts.some(
    (part) => hasPositiveAmount(part) || hasPositivePercentage(part)
  );
}

/**
 * Allocates `totalCents` across positive `weights` so every share is >= 1 cent
 * and the sum equals `totalCents` exactly, placing any rounding residual on the
 * largest share.
 */
function allocateByWeights(
  totalCents: number,
  weights: ReadonlyArray<number>
): number[] | null {
  const count = weights.length;
  if (count === 0 || totalCents < count) {
    return null;
  }

  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  if (!Number.isFinite(weightSum) || weightSum <= 0) {
    return null;
  }

  const rawCents = weights.map((w) => (w / weightSum) * totalCents);
  const rounded = rawCents.map((val) => Math.max(1, Math.round(val)));

  let largestIdx = 0;
  for (let i = 1; i < weights.length; i++) {
    if (weights[i]! > weights[largestIdx]!) {
      largestIdx = i;
    }
  }

  const diff = totalCents - rounded.reduce((sum, c) => sum + c, 0);
  rounded[largestIdx] = rounded[largestIdx]! + diff;

  if (rounded.some((c) => c <= 0)) {
    return null;
  }
  return rounded;
}

function buildResult(
  parts: ReadonlyArray<ParsedPurchasePart>,
  centsByPart: ReadonlyArray<number>,
  sign: number
): SplitPlanResult {
  const splits: PlannedSplitLine[] = parts.map((part, index) => ({
    partIndex: index,
    categoryId: part.categoryId,
    amount: Number(((sign * centsByPart[index]!) / 100).toFixed(2)),
    description: part.description,
  }));
  return { ok: true, splits };
}

/**
 * Computes exact cent-accurate Monarch split amounts for a split note against
 * the actual posted transaction amount (preserving its sign).
 */
export function computeSplitPlan(
  input: ComputeSplitPlanInput
): SplitPlanResult {
  const { parts, actualAmount, approximateTotal } = input;

  if (!isSplitParts(parts)) {
    return { ok: false, reason: "Note does not contain a split breakdown." };
  }
  if (!Number.isFinite(actualAmount) || actualAmount === 0) {
    return { ok: false, reason: "Transaction amount must be non-zero." };
  }

  const totalCents = Math.round(Math.abs(actualAmount) * 100);
  const sign = actualAmount < 0 ? -1 : 1;

  if (totalCents < parts.length) {
    return {
      ok: false,
      reason: "Transaction amount is too small to split across all parts.",
    };
  }

  const hasAnyPct = parts.some(hasPositivePercentage);
  const hasAnyFixed = parts.some(hasPositiveAmount);

  // Case 1: Percentage-based splits (optionally with a remainder part or mixed fixed amount)
  if (hasAnyPct) {
    if (!hasAnyFixed) {
      const pctIndices: number[] = [];
      const remIndices: number[] = [];
      let pctSum = 0;

      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]!;
        if (hasPositivePercentage(p)) {
          pctIndices.push(i);
          pctSum += p.percentage!;
        } else {
          remIndices.push(i);
        }
      }

      if (remIndices.length > 0 && pctSum >= 100) {
        return {
          ok: false,
          reason: "Split percentages leave no room for the remainder part.",
        };
      }

      const weights = new Array<number>(parts.length).fill(0);
      if (remIndices.length === 0) {
        for (const i of pctIndices) {
          weights[i] = parts[i]!.percentage!;
        }
      } else {
        for (const i of pctIndices) {
          weights[i] = parts[i]!.percentage!;
        }
        const remEach = (100 - pctSum) / remIndices.length;
        for (const i of remIndices) {
          weights[i] = remEach;
        }
      }

      const allocated = allocateByWeights(totalCents, weights);
      if (!allocated) {
        return { ok: false, reason: "Could not allocate percentage splits." };
      }
      return buildResult(parts, allocated, sign);
    }

    // Mixed fixed dollars + percentages (+ optional remainder)
    const centsByPart = new Array<number>(parts.length).fill(0);
    let fixedCents = 0;
    let pctCents = 0;
    const remIndices: number[] = [];
    let largestIdx = 0;

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      if (hasPositiveAmount(p)) {
        const c = Math.round(p.amount! * 100);
        centsByPart[i] = c;
        fixedCents += c;
      } else if (hasPositivePercentage(p)) {
        const c = Math.round((p.percentage! / 100) * totalCents);
        centsByPart[i] = c;
        pctCents += c;
      } else {
        remIndices.push(i);
      }
    }

    if (remIndices.length === 0) {
      const weights = centsByPart.map((c) => Math.max(1, c));
      const allocated = allocateByWeights(totalCents, weights);
      if (!allocated) {
        return { ok: false, reason: "Could not allocate mixed split." };
      }
      return buildResult(parts, allocated, sign);
    }

    const remainingCents = totalCents - fixedCents - pctCents;
    if (remainingCents < remIndices.length) {
      return {
        ok: false,
        reason: "Fixed and percentage split amounts exceed the actual total.",
      };
    }

    const remEach = Math.floor(remainingCents / remIndices.length);
    let remLeftover = remainingCents - remEach * remIndices.length;
    for (const idx of remIndices) {
      centsByPart[idx] = remEach + (remLeftover > 0 ? 1 : 0);
      if (remLeftover > 0) remLeftover--;
    }

    for (let i = 1; i < centsByPart.length; i++) {
      if (centsByPart[i]! > centsByPart[largestIdx]!) {
        largestIdx = i;
      }
    }
    const diff = totalCents - centsByPart.reduce((s, c) => s + c, 0);
    centsByPart[largestIdx] = centsByPart[largestIdx]! + diff;

    if (centsByPart.some((c) => c <= 0)) {
      return { ok: false, reason: "Could not allocate mixed split." };
    }
    return buildResult(parts, centsByPart, sign);
  }

  // Case 2 & 3: Dollar-based splits (either fixed + remainder, or all rough dollars)
  const fixedIndices: number[] = [];
  const remIndices: number[] = [];
  let fixedCentsSum = 0;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (hasPositiveAmount(p)) {
      fixedIndices.push(i);
      fixedCentsSum += Math.round(p.amount! * 100);
    } else {
      remIndices.push(i);
    }
  }

  // Case 3: All parts have rough dollar amounts -> scale proportionally to exact total
  if (remIndices.length === 0) {
    const weights = parts.map((p) => p.amount!);
    const allocated = allocateByWeights(totalCents, weights);
    if (!allocated) {
      return {
        ok: false,
        reason: "Could not proportionally allocate split amounts.",
      };
    }
    return buildResult(parts, allocated, sign);
  }

  // Case 2: Fixed + remainder ("$40 clothing and the rest grocery")
  const remainingCents = totalCents - fixedCentsSum;
  if (remainingCents >= remIndices.length) {
    const centsByPart = new Array<number>(parts.length).fill(0);
    for (const i of fixedIndices) {
      centsByPart[i] = Math.round(parts[i]!.amount! * 100);
    }
    const remEach = Math.floor(remainingCents / remIndices.length);
    let remLeftover = remainingCents - remEach * remIndices.length;
    for (const i of remIndices) {
      centsByPart[i] = remEach + (remLeftover > 0 ? 1 : 0);
      if (remLeftover > 0) remLeftover--;
    }
    return buildResult(parts, centsByPart, sign);
  }

  // Edge case: Fixed part(s) meet or exceed actual charge
  const approxTotalCents =
    typeof approximateTotal === "number" &&
    Number.isFinite(approximateTotal) &&
    approximateTotal > 0
      ? Math.round(approximateTotal * 100)
      : null;

  if (approxTotalCents !== null && approxTotalCents > fixedCentsSum) {
    const impliedRemEach =
      (approxTotalCents - fixedCentsSum) / remIndices.length;
    const weights = parts.map((p) =>
      hasPositiveAmount(p) ? Math.round(p.amount! * 100) : impliedRemEach
    );
    const allocated = allocateByWeights(totalCents, weights);
    if (!allocated) {
      return {
        ok: false,
        reason: "Could not scale split amounts to the actual charge.",
      };
    }
    return buildResult(parts, allocated, sign);
  }

  return {
    ok: false,
    reason: "Fixed split amounts exceed the actual transaction total.",
  };
}
