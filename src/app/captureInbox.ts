import type { NoteRepository, PurchaseNote } from "../storage/types.ts";

export interface CapturedNoteRecord {
  id: string;
  rawText: string;
  capturedAt: string;
}

export interface CaptureInboxBridge {
  listPendingCaptures(): Promise<CapturedNoteRecord[]>;
  acknowledgeCapture(id: string): Promise<void>;
}

/**
 * Drains raw spoken notes written by the Swift Siri App Intent into the shared
 * App Group container, persists them into SQLite, and removes each inbox file
 * only after SQLite persistence succeeds (crash-safe at-least-once handoff).
 */
export async function drainCaptureInbox(
  inbox: CaptureInboxBridge,
  repo: NoteRepository
): Promise<PurchaseNote[]> {
  const pending = await inbox.listPendingCaptures();
  const imported: PurchaseNote[] = [];

  for (const item of pending) {
    const trimmed = item.rawText.trim();
    if (!trimmed) {
      await inbox.acknowledgeCapture(item.id);
      continue;
    }

    const existing = await repo.getById(item.id);
    if (existing) {
      await inbox.acknowledgeCapture(item.id);
      continue;
    }

    const created = await repo.createRawNote({
      id: item.id,
      rawText: trimmed,
      capturedAt: item.capturedAt,
    });
    await inbox.acknowledgeCapture(item.id);
    imported.push(created);
  }

  return imported;
}
