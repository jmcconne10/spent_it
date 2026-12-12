import type { MonarchCategory } from "../monarch/types.ts";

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
 * "categorize as Kids Clothing", "goes in Christmas", "budget: Travel").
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

  for (const { pattern, category } of terms) {
    const routingPatterns = [
      // "put [it/this] in/into/under/as/to [the] [category/budget] <Category>"
      new RegExp(
        `\\b(?:put|file|place|move|count|log|mark|tag|categorize|categorise|classify|assign)\\s+(?:(?:it|this|that)\\s+)?(?:in|into|under|as|to)\\s+(?:the\\s+)?(?:(?:category|budget)\\s+(?:of\\s+)?)?${pattern}(?=$|[\\s,.;:!?])`,
        "i"
      ),
      // "goes/belongs in/into/under/to [the] <Category>"
      new RegExp(
        `\\b(?:goes|go|belongs?)\\s+(?:in|into|under|to)\\s+(?:the\\s+)?${pattern}(?=$|[\\s,.;:!?])`,
        "i"
      ),
      // "category[:] [the] <Category>" / "budget[:] [the] <Category>"
      new RegExp(
        `\\b(?:category|budget)\\s*(?::|is|as)?\\s+(?:the\\s+)?${pattern}(?=$|[\\s,.;:!?])`,
        "i"
      ),
      // "in/under [the] <Category> budget/category"
      new RegExp(
        `\\b(?:in|into|under)\\s+(?:the\\s+)?${pattern}\\s+(?:budget|category)\\b`,
        "i"
      ),
    ];

    if (routingPatterns.some((regex) => regex.test(text))) {
      return category;
    }
  }

  return null;
}
