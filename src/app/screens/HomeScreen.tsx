import React from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { MonarchCategory } from "../../monarch/types.ts";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationBanner,
  NotedWeeksState,
} from "../../motivation/types.ts";
import type {
  HomeSections,
  NoteStatus,
  PurchaseNote,
  SyncMetadata,
} from "../../storage/types.ts";
import { ClearMonthCard } from "../components/ClearMonthCard.tsx";
import { formatShortIsoDate } from "../formatDate.ts";
import { colors, radii, spacing } from "../theme.ts";
import { APP_VERSION_LABEL } from "../version.ts";

export interface HomeScreenProps {
  sections: HomeSections;
  categories: MonarchCategory[];
  syncMetadata: SyncMetadata;
  authExpired: boolean;
  refreshing: boolean;
  clearMonth: ClearMonthSummary | null;
  weeksState: NotedWeeksState;
  showWeeklyRun: boolean;
  motivationBanners: MotivationBanner[];
  monthRecap: MonthRecap | null;
  captureToast: string | null;
  todayIsoDate: string;
  onDismissBanner: (id: string) => void;
  onDismissRecap: (monthKey: string) => void;
  onRefresh: () => void;
  onSelectNote: (note: PurchaseNote) => void;
  onQuickAdd: () => void;
  onOpenSettings: () => void;
  onOpenMonarch: () => void;
  onReLogin: () => void;
}

export function HomeScreen({
  sections,
  categories,
  syncMetadata,
  authExpired,
  refreshing,
  clearMonth,
  weeksState,
  showWeeklyRun,
  motivationBanners,
  monthRecap,
  captureToast,
  todayIsoDate,
  onDismissBanner,
  onDismissRecap,
  onRefresh,
  onSelectNote,
  onQuickAdd,
  onOpenSettings,
  onOpenMonarch,
  onReLogin,
}: HomeScreenProps) {
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const hasAnyNotes =
    sections.needsAttention.length > 0 ||
    sections.today.length > 0 ||
    sections.recent.length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <View>
            <Text style={styles.headerTitle}>Spent It</Text>
            <Text style={styles.versionText}>{APP_VERSION_LABEL}</Text>
          </View>
          <Pressable style={styles.monarchButton} onPress={onOpenMonarch}>
            <Text style={styles.monarchButtonText}>Monarch ↗</Text>
          </Pressable>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.iconButton} onPress={onQuickAdd}>
            <Text style={styles.addButtonText}>+ Add</Text>
          </Pressable>
          <Pressable style={styles.settingsButton} onPress={onOpenSettings}>
            <Text style={styles.settingsButtonText}>Settings</Text>
          </Pressable>
        </View>
      </View>

      {syncMetadata.lastSyncError ? (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Monarch Sync Failed</Text>
          <Text style={styles.bannerText}>{syncMetadata.lastSyncError}</Text>
          <Text style={styles.bannerMeta}>
            Last worked:{" "}
            {syncMetadata.lastSyncSucceededAt
              ? formatTimestamp(syncMetadata.lastSyncSucceededAt)
              : "Never"}
          </Text>
          {authExpired ? (
            <Pressable style={styles.bannerButton} onPress={onReLogin}>
              <Text style={styles.bannerButtonText}>Sign in again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {captureToast ? (
        <View style={styles.captureToast}>
          <Text style={styles.captureToastText}>{captureToast}</Text>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {sections.needsAttention.length > 0 ? (
          <SectionBlock
            title="Needs Attention"
            notes={sections.needsAttention}
            categoryNameById={categoryNameById}
            onSelectNote={onSelectNote}
          />
        ) : null}

        <ClearMonthCard
          clearMonth={clearMonth}
          weeksState={weeksState}
          showWeeklyRun={showWeeklyRun}
          banners={motivationBanners}
          recap={monthRecap}
          todayIsoDate={todayIsoDate}
          syncFailed={Boolean(syncMetadata.lastSyncError)}
          onDismissBanner={onDismissBanner}
          onDismissRecap={onDismissRecap}
        />

        {!hasAnyNotes ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No purchases logged yet</Text>
            <Text style={styles.emptySubtitle}>
              Say &quot;Hey Siri, log it in Spent It&quot; or tap + Add to
              record a purchase.
            </Text>
          </View>
        ) : null}

        {sections.today.length > 0 ? (
          <SectionBlock
            title="Today"
            notes={sections.today}
            categoryNameById={categoryNameById}
            onSelectNote={onSelectNote}
          />
        ) : null}

        {sections.recent.length > 0 ? (
          <SectionBlock
            title="Recent"
            notes={sections.recent}
            categoryNameById={categoryNameById}
            onSelectNote={onSelectNote}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function SectionBlock({
  title,
  notes,
  categoryNameById,
  onSelectNote,
}: {
  title: string;
  notes: PurchaseNote[];
  categoryNameById: Map<string, string>;
  onSelectNote: (note: PurchaseNote) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {notes.map((note) => {
        const badge = statusBadge(note.status);
        const resolvedCatId =
          note.claim?.matchedCategoryId ?? note.primaryCategoryId;
        const categoryName =
          note.claim?.matchedCategoryName ??
          (resolvedCatId
            ? (categoryNameById.get(resolvedCatId) ?? "Categorized")
            : "Uncategorized");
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
        }
        if (note.claim?.matchedPending) {
          monarchSublineParts.push("Pending");
        }
        const monarchSubline = monarchSublineParts.join(" • ");

        return (
          <Pressable
            key={note.id}
            style={[styles.card, isRed && styles.cardRed]}
            onPress={() => onSelectNote(note)}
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
      })}
    </View>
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

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.textPrimary,
    lineHeight: 24,
  },
  versionText: {
    fontSize: 11,
    fontWeight: "500",
    color: colors.textSecondary,
    marginTop: 1,
  },
  monarchButton: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  monarchButtonText: {
    color: colors.accent,
    fontWeight: "600",
    fontSize: 13,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  iconButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  addButtonText: {
    color: colors.accentText,
    fontWeight: "600",
    fontSize: 14,
  },
  settingsButton: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  settingsButtonText: {
    color: colors.textPrimary,
    fontWeight: "500",
    fontSize: 14,
  },
  banner: {
    backgroundColor: colors.dangerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.dangerBorder,
    padding: spacing.md,
  },
  bannerTitle: {
    color: colors.danger,
    fontWeight: "700",
    fontSize: 14,
  },
  bannerText: {
    color: colors.danger,
    fontSize: 13,
    marginTop: 2,
  },
  bannerMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  bannerButton: {
    alignSelf: "flex-start",
    backgroundColor: colors.danger,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.sm,
    marginTop: spacing.sm,
  },
  bannerButtonText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: "600",
  },
  captureToast: {
    backgroundColor: "#ECFDF5",
    borderBottomWidth: 1,
    borderBottomColor: "#A7F3D0",
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
  },
  captureToastText: {
    color: "#15803D",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  emptyState: {
    paddingVertical: 48,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: "center",
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textSecondary,
    marginBottom: 2,
  },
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
