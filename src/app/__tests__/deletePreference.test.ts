import { describe, expect, it } from "vitest";
import type { PurchaseNote } from "../../storage/types.ts";
import {
  computeNextConfirmPreference,
  computeSwipeTargetOffset,
  resolveDeleteConfirmationMessage,
  SWIPE_ACTION_WIDTH,
} from "../deletePreference.ts";

function makeNote(overrides: Partial<PurchaseNote> = {}): PurchaseNote {
  return {
    id: "n-1",
    rawText: "Target $42 kids shoes",
    capturedAt: "2026-12-05T15:00:00Z",
    status: "parsed_pending_match",
    parseError: null,
    parserEngine: "gemini",
    store: "Target",
    approximateAmount: 42,
    purchasedAt: "2026-12-05",
    primaryCategoryId: "cat-1",
    conciseNote: "Kids shoes",
    parts: [],
    claim: null,
    excludedTransactionIds: [],
    tieCandidateIds: [],
    updatedAt: "2026-12-05T15:00:00Z",
    ...overrides,
  };
}

describe("deletePreference helpers", () => {
  it("persists checkbox changes only when the user confirms delete, never on cancel", () => {
    // Unchecking the box and tapping Delete turns confirmation OFF
    expect(computeNextConfirmPreference(true, false, "confirm")).toBe(false);
    // Keeping the box checked and tapping Delete keeps confirmation ON
    expect(computeNextConfirmPreference(true, true, "confirm")).toBe(true);
    // Unchecking the box then tapping Cancel leaves preference unchanged (still true)
    expect(computeNextConfirmPreference(true, false, "cancel")).toBe(true);
    expect(computeNextConfirmPreference(false, true, "cancel")).toBe(false);
  });

  it("explains Monarch transaction revert in the confirmation message only when the entry is matched", () => {
    const unmatched = resolveDeleteConfirmationMessage(makeNote());
    expect(unmatched.title).toBe("Delete Entry");
    expect(unmatched.body).toContain("Target");
    expect(unmatched.body.toLowerCase()).not.toContain("revert");

    const unparsed = resolveDeleteConfirmationMessage(
      makeNote({ store: null, status: "raw_pending_parse" })
    );
    expect(unparsed.body).toBe("Delete this purchase note?");
    expect(unparsed.body).not.toContain('"');

    const matched = resolveDeleteConfirmationMessage(
      makeNote({
        status: "matched",
        claim: {
          monarchTransactionId: "txn-1",
          originalCategoryId: "cat-old",
          originalNote: "",
          originalNeedsReview: false,
          originalTagIds: [],
          appliedNote: "Kids shoes",
          appliedTagId: "tag-1",
          claimedAt: "2026-12-05T16:00:00Z",
          matchedMerchantName: "TARGET T-0891",
          matchedAmount: -42.5,
        },
      })
    );
    expect(matched.title).toBe("Delete Entry");
    expect(matched.body.toLowerCase()).toContain("revert");
    expect(matched.body).toContain("Monarch");
  });

  it("snaps swipe offset open past threshold or brisk left flick, and snaps closed otherwise", () => {
    // From closed: shallow swipe snaps back to 0
    expect(computeSwipeTargetOffset(-20, -0.1, false, SWIPE_ACTION_WIDTH)).toBe(
      0
    );
    // From closed: past half width snaps open to -SWIPE_ACTION_WIDTH
    expect(
      computeSwipeTargetOffset(
        -(SWIPE_ACTION_WIDTH * 0.6),
        -0.1,
        false,
        SWIPE_ACTION_WIDTH
      )
    ).toBe(-SWIPE_ACTION_WIDTH);
    // From closed: fast left flick snaps open even if distance is modest
    expect(computeSwipeTargetOffset(-24, -0.6, false, SWIPE_ACTION_WIDTH)).toBe(
      -SWIPE_ACTION_WIDTH
    );
    // From open: swiping right closes back to 0
    expect(computeSwipeTargetOffset(25, 0.2, true, SWIPE_ACTION_WIDTH)).toBe(0);
    // From open: tiny accidental wiggle stays open
    expect(computeSwipeTargetOffset(5, 0.05, true, SWIPE_ACTION_WIDTH)).toBe(
      -SWIPE_ACTION_WIDTH
    );
  });
});
