import type { PurchaseNote } from "../storage/types.ts";

export const SWIPE_ACTION_WIDTH = 84;
const SWIPE_OPEN_VELOCITY_THRESHOLD = -0.35;
const SWIPE_CLOSE_VELOCITY_THRESHOLD = 0.25;
const SWIPE_CLOSE_DISTANCE_THRESHOLD = 18;

export function computeNextConfirmPreference(
  current: boolean,
  keepShowingChecked: boolean,
  action: "confirm" | "cancel"
): boolean {
  if (action === "cancel") {
    return current;
  }
  return keepShowingChecked;
}

export function resolveDeleteConfirmationMessage(note: PurchaseNote): {
  title: string;
  body: string;
} {
  const rawLabel = (note.store ?? note.claim?.matchedMerchantName ?? "").trim();
  if (note.claim) {
    return {
      title: "Delete Entry",
      body: rawLabel
        ? `Delete "${rawLabel}" and revert its linked Monarch transaction back to its original category, note, and tags?`
        : "Delete this entry and revert its linked Monarch transaction back to its original category, note, and tags?",
    };
  }
  return {
    title: "Delete Entry",
    body: rawLabel
      ? `Delete the purchase note for "${rawLabel}"?`
      : "Delete this purchase note?",
  };
}

/**
 * Computes the resting translateX offset (0 for closed, -actionWidth for open)
 * after a horizontal pan gesture ends.
 */
export function computeSwipeTargetOffset(
  dx: number,
  vx: number,
  wasOpen: boolean,
  actionWidth: number = SWIPE_ACTION_WIDTH
): number {
  if (wasOpen) {
    if (
      dx > SWIPE_CLOSE_DISTANCE_THRESHOLD ||
      vx > SWIPE_CLOSE_VELOCITY_THRESHOLD
    ) {
      return 0;
    }
    return -actionWidth;
  }

  if (dx <= -actionWidth / 2 || (dx < -16 && vx <= SWIPE_OPEN_VELOCITY_THRESHOLD)) {
    return -actionWidth;
  }
  return 0;
}
