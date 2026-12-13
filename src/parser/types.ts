import type { MonarchCategory } from "../monarch/types.ts";

export type ParserEngine = "apple" | "gemini" | "manual";

export interface ParsedPurchasePart {
  categoryId: string;
  amount: number | null;
  percentage?: number | null;
  description: string;
}

export interface ParsedPurchase {
  store: string;
  approximateAmount: number | null;
  purchasedAt: string;
  parts: ParsedPurchasePart[];
  primaryCategoryId: string;
  conciseNote: string;
}

export type ParseResult =
  | { status: "parsed"; purchase: ParsedPurchase; engine: ParserEngine }
  | { status: "needs_review"; reason: string; engine: ParserEngine };

export interface ParseInput {
  rawText: string;
  capturedAt: string;
  categories: MonarchCategory[];
  baseCategoryGuide: string;
}

export interface NoteParser {
  parse(input: ParseInput): Promise<ParseResult>;
}

export class ParserTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParserTransientError";
  }
}
