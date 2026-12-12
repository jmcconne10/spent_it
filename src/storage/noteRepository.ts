import type { ParsedPurchasePart, ParserEngine } from "../parser/types.ts";
import type {
  CreateRawNoteParams,
  HomeSections,
  NoteRepository,
  NoteStatus,
  PreClaimSnapshot,
  PurchaseNote,
  SqlExecutor,
  SyncMetadata,
} from "./types.ts";

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS purchase_notes (
    id TEXT PRIMARY KEY,
    raw_text TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    status TEXT NOT NULL,
    parse_error TEXT,
    parser_engine TEXT,
    store TEXT,
    approximate_amount REAL,
    purchased_at TEXT,
    primary_category_id TEXT,
    concise_note TEXT,
    parts_json TEXT NOT NULL,
    claim_json TEXT,
    excluded_transaction_ids_json TEXT NOT NULL DEFAULT '[]',
    tie_candidate_ids_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sync_metadata (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    last_sync_succeeded_at TEXT,
    last_sync_error TEXT
  );
`;

const RED_STATUSES = new Set<NoteStatus>([
  "matched_tie",
  "needs_review",
  "never_matched",
]);

interface NoteRow {
  id: string;
  raw_text: string;
  captured_at: string;
  status: string;
  parse_error: string | null;
  parser_engine: string | null;
  store: string | null;
  approximate_amount: number | null;
  purchased_at: string | null;
  primary_category_id: string | null;
  concise_note: string | null;
  parts_json: string;
  claim_json: string | null;
  excluded_transaction_ids_json?: string | null;
  tie_candidate_ids_json?: string | null;
  updated_at: string;
}

export interface NoteRepositoryOptions {
  generateId?: () => string;
}

export function createNoteRepository(
  sql: SqlExecutor,
  options: NoteRepositoryOptions = {}
): NoteRepository {
  const generateId = options.generateId ?? defaultGenerateId;

  return {
    async init(): Promise<void> {
      await sql.exec(SCHEMA_SQL);
      const columns = await sql.all<{ name: string }>(
        "PRAGMA table_info(purchase_notes)"
      );
      const existingNames = new Set(columns.map((c) => c.name));
      if (!existingNames.has("excluded_transaction_ids_json")) {
        await sql.exec(
          "ALTER TABLE purchase_notes ADD COLUMN excluded_transaction_ids_json TEXT NOT NULL DEFAULT '[]'"
        );
      }
      if (!existingNames.has("tie_candidate_ids_json")) {
        await sql.exec(
          "ALTER TABLE purchase_notes ADD COLUMN tie_candidate_ids_json TEXT NOT NULL DEFAULT '[]'"
        );
      }
    },

    async createRawNote(params: CreateRawNoteParams): Promise<PurchaseNote> {
      const note: PurchaseNote = {
        id: params.id ?? generateId(),
        rawText: params.rawText,
        capturedAt: params.capturedAt,
        status: "raw_pending_parse",
        parseError: null,
        parserEngine: null,
        store: null,
        approximateAmount: null,
        purchasedAt: null,
        primaryCategoryId: null,
        conciseNote: null,
        parts: [],
        claim: null,
        excludedTransactionIds: [],
        tieCandidateIds: [],
        updatedAt: params.capturedAt,
      };
      await this.save(note);
      return note;
    },

    async getById(id: string): Promise<PurchaseNote | null> {
      const row = await sql.get<NoteRow>(
        "SELECT * FROM purchase_notes WHERE id = ?",
        [id]
      );
      return row ? rowToNote(row) : null;
    },

    async save(note: PurchaseNote): Promise<void> {
      await sql.run(
        `INSERT OR REPLACE INTO purchase_notes (
          id, raw_text, captured_at, status, parse_error, parser_engine,
          store, approximate_amount, purchased_at, primary_category_id,
          concise_note, parts_json, claim_json,
          excluded_transaction_ids_json, tie_candidate_ids_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          note.id,
          note.rawText,
          note.capturedAt,
          note.status,
          note.parseError,
          note.parserEngine,
          note.store,
          note.approximateAmount,
          note.purchasedAt,
          note.primaryCategoryId,
          note.conciseNote,
          JSON.stringify(note.parts),
          note.claim ? JSON.stringify(note.claim) : null,
          JSON.stringify(note.excludedTransactionIds ?? []),
          JSON.stringify(note.tieCandidateIds ?? []),
          note.updatedAt,
        ]
      );
    },

    async delete(id: string): Promise<void> {
      await sql.run("DELETE FROM purchase_notes WHERE id = ?", [id]);
    },

    async listByStatuses(statuses: NoteStatus[]): Promise<PurchaseNote[]> {
      if (statuses.length === 0) {
        return [];
      }
      const placeholders = statuses.map(() => "?").join(", ");
      const rows = await sql.all<NoteRow>(
        `SELECT * FROM purchase_notes WHERE status IN (${placeholders}) ORDER BY captured_at DESC`,
        statuses
      );
      return rows.map(rowToNote);
    },

    async listAll(): Promise<PurchaseNote[]> {
      const rows = await sql.all<NoteRow>(
        "SELECT * FROM purchase_notes ORDER BY captured_at DESC"
      );
      return rows.map(rowToNote);
    },

    async getHomeSections(todayIsoDate: string): Promise<HomeSections> {
      const rows = await sql.all<NoteRow>(
        "SELECT * FROM purchase_notes ORDER BY captured_at DESC"
      );
      const allNotes = rows.map(rowToNote);

      const cutoffDate = computeRecentCutoffDate(todayIsoDate);
      const needsAttention: PurchaseNote[] = [];
      const today: PurchaseNote[] = [];
      const recent: PurchaseNote[] = [];

      for (const note of allNotes) {
        if (RED_STATUSES.has(note.status)) {
          needsAttention.push(note);
          continue;
        }
        const noteDate = note.capturedAt.slice(0, 10);
        if (noteDate === todayIsoDate) {
          today.push(note);
        } else if (noteDate < todayIsoDate && noteDate >= cutoffDate) {
          recent.push(note);
        }
      }

      return { needsAttention, today, recent };
    },

    async getSyncMetadata(): Promise<SyncMetadata> {
      const row = await sql.get<{
        last_sync_succeeded_at: string | null;
        last_sync_error: string | null;
      }>(
        "SELECT last_sync_succeeded_at, last_sync_error FROM sync_metadata WHERE id = 1"
      );
      return {
        lastSyncSucceededAt: row?.last_sync_succeeded_at ?? null,
        lastSyncError: row?.last_sync_error ?? null,
      };
    },

    async setSyncMetadata(meta: SyncMetadata): Promise<void> {
      await sql.run(
        `INSERT OR REPLACE INTO sync_metadata (id, last_sync_succeeded_at, last_sync_error)
         VALUES (1, ?, ?)`,
        [meta.lastSyncSucceededAt, meta.lastSyncError]
      );
    },
  };
}

/**
 * Earlier of (today - 14 days) or (1st of the current month), as YYYY-MM-DD.
 */
function computeRecentCutoffDate(todayIsoDate: string): string {
  const [yearStr, monthStr, dayStr] = todayIsoDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const firstOfMonth = `${yearStr}-${monthStr}-01`;
  const fourteenDaysAgoDate = new Date(Date.UTC(year, month - 1, day - 14));
  const fourteenDaysAgo = fourteenDaysAgoDate.toISOString().slice(0, 10);

  return fourteenDaysAgo < firstOfMonth ? fourteenDaysAgo : firstOfMonth;
}

function defaultGenerateId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function rowToNote(row: NoteRow): PurchaseNote {
  return {
    id: row.id,
    rawText: row.raw_text,
    capturedAt: row.captured_at,
    status: row.status as NoteStatus,
    parseError: row.parse_error,
    parserEngine: row.parser_engine as ParserEngine | null,
    store: row.store,
    approximateAmount: row.approximate_amount,
    purchasedAt: row.purchased_at,
    primaryCategoryId: row.primary_category_id,
    conciseNote: row.concise_note,
    parts: JSON.parse(row.parts_json) as ParsedPurchasePart[],
    claim: row.claim_json
      ? (JSON.parse(row.claim_json) as PreClaimSnapshot)
      : null,
    excludedTransactionIds: parseStringArray(row.excluded_transaction_ids_json),
    tieCandidateIds: parseStringArray(row.tie_candidate_ids_json),
    updatedAt: row.updated_at,
  };
}

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}
