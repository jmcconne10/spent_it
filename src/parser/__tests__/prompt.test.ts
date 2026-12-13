import { describe, expect, it } from "vitest";
import { buildParsePrompt } from "../prompt.ts";

describe("buildParsePrompt", () => {
  it("includes the spoken note, capture timestamp, Monarch categories, and base category guide", () => {
    const prompt = buildParsePrompt({
      rawText: "Just went to Walmart, about $50 on sporting equipment for the kids",
      capturedAt: "2026-12-05T18:30:00Z",
      categories: [
        { id: "cat-1", name: "Groceries", groupName: "Food & Dining" },
        { id: "cat-2", name: "Sporting Goods", groupName: "Shopping" },
      ],
      baseCategoryGuide: "## Sporting Goods\nKids sports gear, balls, cleats.",
    });

    expect(prompt).toContain("2026-12-05T18:30:00Z");
    expect(prompt).toContain("- Groceries (Food & Dining)");
    expect(prompt).toContain("- Sporting Goods (Shopping)");
    expect(prompt).not.toContain("cat-1:");
    expect(prompt).toContain("categoryName");
    expect(prompt).toContain("percentage");
    expect(prompt).toContain("Explicit category override");
    expect(prompt).toContain("the rest");
    expect(prompt).toContain("## Sporting Goods");
    expect(prompt).toContain("Kids sports gear, balls, cleats.");
    expect(prompt).toContain(
      "Just went to Walmart, about $50 on sporting equipment for the kids"
    );
  });
});
