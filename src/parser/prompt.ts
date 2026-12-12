import type { ParseInput } from "./types.ts";

export function buildParsePrompt(input: ParseInput): string {
  const categoryLines = input.categories
    .map((cat) =>
      cat.groupName ? `- ${cat.name} (${cat.groupName})` : `- ${cat.name}`
    )
    .join("\n");

  const guideSection = input.baseCategoryGuide.trim()
    ? input.baseCategoryGuide.trim()
    : "(No category guide provided.)";

  return [
    "You extract structured purchase details from a spoken note for Monarch Money.",
    "Return JSON only matching this shape:",
    '{ "store": string, "approximateAmount": number | null, "purchasedAt": string | null, "parts": [{ "categoryName": string, "amount": number | null, "description": string }], "conciseNote": string }',
    "",
    "Rules:",
    '- HIGHEST PRIORITY — Explicit category override: If the user explicitly names a category or budget (e.g. "put in miscellaneous", "categorize as Travel", "under Gifts", "goes in Christmas", "budget: Dining"), you MUST use that matching Monarch category as the primary category—even if the store, item description, or Category Guide normally points elsewhere.',
    "- Pick every categoryName strictly from the Monarch Categories list below (copy the category name exactly, without the parenthetical group). Never invent a category.",
    "- If the user omits the total amount, set approximateAmount to null.",
    `- Note capture timestamp is ${input.capturedAt}. If the user mentions a relative or past date (like "yesterday"), return an ISO date (YYYY-MM-DD) in purchasedAt; otherwise set purchasedAt to null.`,
    "- List the primary/main category first in parts. If multiple items/categories are mentioned, include each in parts and summarize all of them concisely in conciseNote (e.g. \"Groceries; also ~$30 dog food\").",
    '- Keep conciseNote clean and readable (drop filler words like "um", "just went to", and category-routing commands like "put in miscellaneous").',
    "",
    "Monarch Categories:",
    categoryLines,
    "",
    "Category Guide:",
    guideSection,
    "",
    "Spoken Note:",
    input.rawText.trim(),
  ].join("\n");
}
