import { describe, expect, it } from "vitest";
import { DEFAULT_BASE_CATEGORY_GUIDE } from "../../assets/defaultCategoryGuide.ts";
import {
  createCategoryGuideStore,
  type TextFileAdapter,
} from "../categoryGuideStore.ts";

function createMemoryTextFile(): TextFileAdapter {
  let content: string | null = null;
  return {
    async readText() {
      return content;
    },
    async writeText(next) {
      content = next;
    },
  };
}

describe("createCategoryGuideStore", () => {
  it("returns the bundled starter guide when no custom guide has been imported", async () => {
    const store = createCategoryGuideStore(createMemoryTextFile());
    const guide = await store.getBaseGuide();
    expect(guide).toBe(DEFAULT_BASE_CATEGORY_GUIDE);
  });

  it("imports and returns a custom markdown guide, rejecting empty files", async () => {
    const store = createCategoryGuideStore(createMemoryTextFile());
    await expect(store.importBaseGuide("   ")).rejects.toThrow("empty");

    await store.importBaseGuide("## Groceries\nCustom rules for our household.");
    expect(await store.getBaseGuide()).toBe(
      "## Groceries\nCustom rules for our household."
    );
  });

  it("resets a custom guide back to the bundled starter guide", async () => {
    const store = createCategoryGuideStore(createMemoryTextFile());
    await store.importBaseGuide("## Custom\nMy custom rule");
    expect(await store.getBaseGuide()).toBe("## Custom\nMy custom rule");

    await store.resetBaseGuide();
    expect(await store.getBaseGuide()).toBe(DEFAULT_BASE_CATEGORY_GUIDE);
  });
});
