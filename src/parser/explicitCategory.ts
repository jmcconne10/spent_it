import type { MonarchCategory } from "../monarch/types.ts";

const BOUNDARY_AFTER = "(?=$|[^\\w&])";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildCategoryTerms(
  categories: ReadonlyArray<MonarchCategory>
): Array<{ pattern: string; length: number; category: MonarchCategory }> {
  const entries: Array<{
    pattern: string;
    length: number;
    category: MonarchCategory;
  }> = [];

  for (const category of categories) {
    const trimmed = category.name.trim();
    if (!trimmed) {
      continue;
    }

    const variants = new Set<string>([trimmed.toLowerCase()]);
    if (trimmed.includes("&")) {
      variants.add(trimmed.toLowerCase().replace(/\s*&\s*/g, " and "));
    }
    if (trimmed.toLowerCase() === "miscellaneous") {
      variants.add("misc");
    }

    for (const variant of variants) {
      const normalizedSpaces = variant.replace(/\s+/g, " ").trim();
      const pattern = normalizedSpaces
        .split(" ")
        .map((token) => escapeRegExp(token))
        .join("\\s+");
      entries.push({
        pattern,
        length: normalizedSpaces.length,
        category,
      });
    }
  }

  // Match longest category names first so "Kids Clothing" beats "Clothing"
  return entries.sort((a, b) => b.length - a.length);
}

/**
 * Deterministically detects when the user explicitly commands Spent It to route a
 * purchase into a specific Monarch category/budget (e.g. "put in miscellaneous",
 * "categorize as Kids Clothing", "goes in Christmas", "budget: Travel", "under Gifts").
 *
 * Returns null for casual descriptions that do not contain an explicit routing cue.
 */
export function detectExplicitCategory(
  rawText: string,
  categories: ReadonlyArray<MonarchCategory>
): MonarchCategory | null {
  const text = rawText.trim();
  if (!text || categories.length === 0) {
    return null;
  }

  const terms = buildCategoryTerms(categories);

  const cueBuilders: Array<(pattern: string) => RegExp> = [
    // "put/categorize/file/log/mark/tag/count/assign [it/this] in/into/under/as/to [the] [category/budget] <Category>"
    (p) =>
      new RegExp(
        `\\b(?:put|file|place|move|count|log|mark|tag|categorize|categorise|classify|assign)\\s+(?:(?:it|this|that)\\s+)?(?:in|into|under|as|to)\\s+(?:the\\s+)?(?:(?:category|budget)\\s+(?:of\\s+)?)?${p}${BOUNDARY_AFTER}`,
        "i"
      ),
    // "goes/belongs in/into/under [the] <Category>" (excludes casual "go to the gym/gas station")
    (p) =>
      new RegExp(
        `\\b(?:goes|belongs?)\\s+(?:in|into|under)\\s+(?:the\\s+)?${p}${BOUNDARY_AFTER}`,
        "i"
      ),
    // "category: <Category>" / "budget:<Category>" / "category is/as <Category>"
    (p) =>
      new RegExp(
        `\\b(?:category|budget)(?:\\s*:\\s*|\\s+(?:is|as)\\s+)(?:the\\s+)?${p}${BOUNDARY_AFTER}`,
        "i"
      ),
    // "in/into/under [the] <Category> budget/category"
    (p) =>
      new RegExp(
        `\\b(?:in|into|under)\\s+(?:the\\s+)?${p}\\s+(?:budget|category)\\b`,
        "i"
      ),
    // Clause-initial standalone "under [the] <Category>" (e.g. "Target $40, under Gifts")
    (p) =>
      new RegExp(
        `(?:^|[,.;:!?-]\\s*)under\\s+(?:the\\s+)?${p}${BOUNDARY_AFTER}`,
        "i"
      ),
  ];

  // Evaluate strongest explicit cues first, longest category term first within each cue
  for (const buildRegex of cueBuilders) {
    for (const { pattern, category } of terms) {
      if (buildRegex(pattern).test(text)) {
        return category;
      }
    }
  }

  return null;
}
