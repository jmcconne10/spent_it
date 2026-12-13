import type { ParsedPurchasePart, ParserEngine } from "../parser/types.ts";

export type NoteStatus =
  | "raw_pending_parse"
  | "parsed_pending_match"
  | "matched"
  | "matched_tie"
  | "never_matched"
  | "needs_review";

export interface AppliedSplitSnapshot {
  monarchTransactionId: string;
  categoryId: string;
  categoryName: string | null;
  amount: number;
  appliedNote: string;
}

export interface PreClaimSnapshot {
  monarchTransactionId: string;
  originalCategoryId: string | null;
  originalNote: string;
  originalNeedsReview: boolean;
  originalTagIds: string[];
  appliedNote: string;
  appliedTagId: string;
  claimedAt: string;
  matchedMerchantName?: string;
  matchedAccountName?: string | null;
  matchedAmount?: number;
  matchedDate?: string;
  matchedCategoryId?: string | null;
  matchedCategoryName?: string | null;
  matchedPending?: boolean;
  appliedSplits?: AppliedSplitSnapshot[];
}

export interface PurchaseNote {
  id: string;
  rawText: string;
  capturedAt: string;
  status: NoteStatus;
  parseError: string | null;
  parserEngine: ParserEngine | null;
  store: string | null;
  approximateAmount: number | null;
  purchasedAt: string | null;
  primaryCategoryId: string | null;
  conciseNote: string | null;
  parts: ParsedPurchasePart[];
  claim: PreClaimSnapshot | null;
  excludedTransactionIds: string[];
  tieCandidateIds: string[];
  updatedAt: string;
}

export interface CreateRawNoteParams {
  id?: string;
  rawText: string;
  capturedAt: string;
}

export interface HomeSections {
  needsAttention: PurchaseNote[];
  today: PurchaseNote[];
  recent: PurchaseNote[];
}

export interface SyncMetadata {
  lastSyncSucceededAt: string | null;
  lastSyncError: string | null;
}

export type SqlParam = string | number | null;

export interface SqlExecutor {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  get<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
}

export interface NoteRepository {
  init(): Promise<void>;
  createRawNote(params: CreateRawNoteParams): Promise<PurchaseNote>;
  getById(id: string): Promise<PurchaseNote | null>;
  save(note: PurchaseNote): Promise<void>;
  delete(id: string): Promise<void>;
  listByStatuses(statuses: NoteStatus[]): Promise<PurchaseNote[]>;
  listAll(): Promise<PurchaseNote[]>;
  getHomeSections(todayIsoDate: string): Promise<HomeSections>;
  getSyncMetadata(): Promise<SyncMetadata>;
  setSyncMetadata(meta: SyncMetadata): Promise<void>;
}
