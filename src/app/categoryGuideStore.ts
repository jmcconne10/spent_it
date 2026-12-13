import { DEFAULT_BASE_CATEGORY_GUIDE } from "../assets/defaultCategoryGuide.ts";

export interface TextFileAdapter {
  readText(): Promise<string | null>;
  writeText(content: string): Promise<void>;
}

export interface CategoryGuideStore {
  getBaseGuide(): Promise<string>;
  importBaseGuide(markdown: string): Promise<void>;
  resetBaseGuide(): Promise<void>;
}

export function createCategoryGuideStore(
  fileAdapter: TextFileAdapter
): CategoryGuideStore {
  return {
    async getBaseGuide(): Promise<string> {
      const custom = await fileAdapter.readText();
      if (custom && custom.trim().length > 0) {
        return custom;
      }
      return DEFAULT_BASE_CATEGORY_GUIDE;
    },

    async importBaseGuide(markdown: string): Promise<void> {
      const trimmed = markdown.trim();
      if (!trimmed) {
        throw new Error("Category guide file is empty.");
      }
      await fileAdapter.writeText(markdown);
    },

    async resetBaseGuide(): Promise<void> {
      await fileAdapter.writeText("");
    },
  };
}
