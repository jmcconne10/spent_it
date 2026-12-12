import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { NoteStatus, PurchaseNote } from "../../storage/types.ts";
import { formatShortIsoDate } from "../formatDate.ts";
import { colors, radii, spacing } from "../theme.ts";
import { resolveNoteCategoryLabel } from "../transactionFilters.ts";

export interface NoteCardProps {
  note: PurchaseNote;
  categoryNameById: ReadonlyMap<string, string>;
  onPress: (note: PurchaseNote) => void;
}

export function NoteCard({ note, categoryNameById, onPress }: NoteCardProps) {
  const badge = statusBadge(note.status);
  const categoryName = resolveNoteCategoryLabel(note, categoryNameById);
  const isRed =
    note.status === "matched_tie" ||
    note.status === "needs_review" ||
    note.status === "never_matched";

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
      {monarchSubline ? (
        <Text style={styles.monarchSubline} numberOfLines={1}>
          {monarchSubline}
        </Text>
      ) : null}
      <View style={styles.cardBottom}>
        <Text style={styles.categoryText}>{categoryName}</Text>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Text style={[styles.badgeText, { color: badge.fg }]}>
            {badge.label}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function statusBadge(status: NoteStatus): {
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
        label: "Waiting for match",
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
  },
  categoryText: {
    fontSize: 13,
    color: colors.textSecondary,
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
