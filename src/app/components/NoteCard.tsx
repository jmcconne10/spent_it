import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isSplitParts } from "../../matcher/splitMath.ts";
import type { NoteStatus, PurchaseNote } from "../../storage/types.ts";
import { formatShortIsoDate } from "../formatDate.ts";
import { colors, radii, spacing } from "../theme.ts";
import {
  getStatusBucket,
  resolveNoteCategoryLabel,
} from "../transactionFilters.ts";

export interface NoteCardProps {
  note: PurchaseNote;
  categoryNameById: ReadonlyMap<string, string>;
  onPress: (note: PurchaseNote) => void;
}

export function NoteCard({ note, categoryNameById, onPress }: NoteCardProps) {
  const isPendingSplit =
    note.status === "parsed_pending_match" && isSplitParts(note.parts);
  const badge = statusBadge(note.status, isPendingSplit);
  const categoryName = resolveNoteCategoryLabel(note, categoryNameById);
  const isRed = getStatusBucket(note.status) === "needs_attention";

  const amountLabel =
    note.claim?.matchedAmount !== undefined
      ? `$${Math.abs(note.claim.matchedAmount).toFixed(2)}`
      : note.approximateAmount !== null
        ? `~$${note.approximateAmount.toFixed(2)}`
        : "";

  const monarchSublineParts: string[] = [];
  if (note.claim?.matchedAccountName) {
    monarchSublineParts.push(note.claim.matchedAccountName);
  }
  if (note.claim?.matchedDate) {
    monarchSublineParts.push(formatShortIsoDate(note.claim.matchedDate));
  } else if (note.purchasedAt) {
    monarchSublineParts.push(formatShortIsoDate(note.purchasedAt));
  }
  if (note.claim?.matchedPending) {
    monarchSublineParts.push("Pending");
  }
  const monarchSubline = monarchSublineParts.join(" • ");

  const appliedSplitSummary =
    note.claim?.appliedSplits && note.claim.appliedSplits.length > 1
      ? note.claim.appliedSplits
          .map((s) => {
            const cat =
              s.categoryName ?? categoryNameById.get(s.categoryId) ?? "Split";
            return `$${Math.abs(s.amount).toFixed(2)} ${cat}`;
          })
          .join(" · ")
      : null;

  return (
    <Pressable
      style={[styles.card, isRed && styles.cardRed]}
      onPress={() => onPress(note)}
    >
      <View style={styles.cardTop}>
        <Text style={styles.storeName} numberOfLines={1}>
          {note.store ?? note.claim?.matchedMerchantName ?? "Pending parse"}
        </Text>
        <Text style={styles.amount}>{amountLabel}</Text>
      </View>
      <Text style={styles.noteText} numberOfLines={2}>
        {note.conciseNote ?? note.rawText}
      </Text>
      {appliedSplitSummary ? (
        <Text style={styles.splitSummaryLine} numberOfLines={1}>
          {appliedSplitSummary}
        </Text>
      ) : null}
      {monarchSubline ? (
        <Text style={styles.monarchSubline} numberOfLines={1}>
          {monarchSubline}
        </Text>
      ) : null}
      <View style={styles.cardBottom}>
        <Text style={styles.categoryText} numberOfLines={1}>
          {categoryName}
        </Text>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Text style={[styles.badgeText, { color: badge.fg }]}>
            {badge.label}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function statusBadge(
  status: NoteStatus,
  isPendingSplit = false
): {
  label: string;
  bg: string;
  fg: string;
} {
  switch (status) {
    case "matched":
      return { label: "Matched", bg: colors.successBg, fg: colors.success };
    case "matched_tie":
      return { label: "Tie — check", bg: colors.dangerBg, fg: colors.danger };
    case "needs_review":
      return { label: "Needs review", bg: colors.dangerBg, fg: colors.danger };
    case "never_matched":
      return {
        label: "Never matched",
        bg: colors.dangerBg,
        fg: colors.danger,
      };
    case "raw_pending_parse":
      return { label: "Parsing…", bg: colors.warningBg, fg: colors.warning };
    case "parsed_pending_match":
      return {
        label: isPendingSplit ? "Waiting to post (split)" : "Waiting for match",
        bg: colors.warningBg,
        fg: colors.warning,
      };
  }
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  cardRed: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerBg,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  storeName: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
    flex: 1,
  },
  amount: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
    marginLeft: spacing.sm,
  },
  noteText: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  splitSummaryLine: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.accent,
  },
  monarchSubline: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textSecondary,
  },
  cardBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 2,
    gap: spacing.sm,
  },
  categoryText: {
    fontSize: 13,
    color: colors.textSecondary,
    flex: 1,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
