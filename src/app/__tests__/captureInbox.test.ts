import { describe, expect, it } from "vitest";
import { createNodeSqliteExecutor } from "../../storage/nodeSqliteExecutor.ts";
import { createNoteRepository } from "../../storage/noteRepository.ts";
import {
  drainCaptureInbox,
  type CaptureInboxBridge,
  type CapturedNoteRecord,
} from "../captureInbox.ts";

describe("drainCaptureInbox", () => {
  it("imports pending Siri captures into SQLite, acknowledges them, and ignores duplicates safely", async () => {
    const repo = createNoteRepository(createNodeSqliteExecutor(":memory:"));
    await repo.init();

    const queue: CapturedNoteRecord[] = [
      {
        id: "siri-1",
        rawText: "Walmart about $50 on soccer cleats",
        capturedAt: "2026-12-05T18:30:00Z",
      },
      {
        id: "siri-blank",
        rawText: "   ",
        capturedAt: "2026-12-05T18:31:00Z",
      },
    ];
    const acknowledged: string[] = [];

    const bridge: CaptureInboxBridge = {
      async listPendingCaptures() {
        return queue.filter((q) => !acknowledged.includes(q.id));
      },
      async acknowledgeCapture(id) {
        acknowledged.push(id);
      },
    };

    const imported = await drainCaptureInbox(bridge, repo);
    expect(imported).toHaveLength(1);
    expect(imported[0]?.id).toBe("siri-1");
    expect(imported[0]?.status).toBe("raw_pending_parse");
    expect(acknowledged).toEqual(["siri-1", "siri-blank"]);

    // Simulate a crash before acknowledge by re-presenting siri-1: should deduplicate cleanly
    acknowledged.length = 0;
    const secondRun = await drainCaptureInbox(bridge, repo);
    expect(secondRun).toHaveLength(0);
    expect(acknowledged).toEqual(["siri-1", "siri-blank"]);
  });
});
