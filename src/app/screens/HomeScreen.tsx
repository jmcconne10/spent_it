import React, { useMemo } from "react";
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
  PurchaseNote,
  SyncMetadata,
} from "../../storage/types.ts";
import { ClearMonthCard } from "../components/ClearMonthCard.tsx";
import { SwipeableNoteCard } from "../components/SwipeableNoteCard.tsx";
import { colors, radii, spacing } from "../theme.ts";
import { getStatusBucket } from "../transactionFilters.ts";
import { APP_VERSION_LABEL } from "../version.ts";

export interface HomeScreenProps {
  sections: HomeSections;
  waitingNotes: PurchaseNote[];
  totalNotesCount: number;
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
  openSwipeId: string | null;
  deletingNoteId: string | null;
  onOpenSwipeChange: (noteId: string | null) => void;
  onDismissBanner: (id: string) => void;
  onDismissRecap: (monthKey: string) => void;
  onRefresh: () => void;
  onSelectNote: (note: PurchaseNote) => void;
  onDeleteNote: (note: PurchaseNote) => void;
  onQuickAdd: () => void;
  onViewAllTransactions: () => void;
  onOpenMonarch: () => void;
  onReLogin: () => void;
}

export function HomeScreen({
  sections,
  waitingNotes,
  totalNotesCount,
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
  openSwipeId,
  deletingNoteId,
  onOpenSwipeChange,
  onDismissBanner,
  onDismissRecap,
  onRefresh,
  onSelectNote,
  onDeleteNote,
  onQuickAdd,
  onViewAllTransactions,
  onOpenMonarch,
  onReLogin,
}: HomeScreenProps) {
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const handleSwipeStart = (noteId: string) => {
    if (openSwipeId && openSwipeId !== noteId) {
      onOpenSwipeChange(null);
    }
  };

  const handleSelectNote = (note: PurchaseNote) => {
    onOpenSwipeChange(null);
    onSelectNote(note);
  };

  const hasAnyNotes = totalNotesCount > 0;
  const todayMatched = useMemo(
    () => sections.today.filter((n) => getStatusBucket(n.status) !== "waiting"),
    [sections.today]
  );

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
        <Pressable style={styles.iconButton} onPress={onQuickAdd}>
          <Text style={styles.addButtonText}>+ Add</Text>
        </Pressable>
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
        onScrollBeginDrag={() => onOpenSwipeChange(null)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {sections.needsAttention.length > 0 ? (
          <SectionBlock
            title="Needs Attention"
            notes={sections.needsAttention}
            categoryNameById={categoryNameById}
            openSwipeId={openSwipeId}
            deletingNoteId={deletingNoteId}
            onSwipeStart={handleSwipeStart}
            onOpenSwipe={onOpenSwipeChange}
            onCloseSwipe={() => onOpenSwipeChange(null)}
            onSelectNote={handleSelectNote}
            onDeleteNote={onDeleteNote}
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

        {waitingNotes.length > 0 ? (
          <SectionBlock
            title="Waiting for Match"
            notes={waitingNotes}
            categoryNameById={categoryNameById}
            openSwipeId={openSwipeId}
            deletingNoteId={deletingNoteId}
            onSwipeStart={handleSwipeStart}
            onOpenSwipe={onOpenSwipeChange}
            onCloseSwipe={() => onOpenSwipeChange(null)}
            onSelectNote={handleSelectNote}
            onDeleteNote={onDeleteNote}
          />
        ) : null}

        {todayMatched.length > 0 ? (
          <SectionBlock
            title="Today"
            notes={todayMatched}
            categoryNameById={categoryNameById}
            openSwipeId={openSwipeId}
            deletingNoteId={deletingNoteId}
            onSwipeStart={handleSwipeStart}
            onOpenSwipe={onOpenSwipeChange}
            onCloseSwipe={() => onOpenSwipeChange(null)}
            onSelectNote={handleSelectNote}
            onDeleteNote={onDeleteNote}
          />
        ) : null}

        {hasAnyNotes ? (
          <Pressable
            style={styles.viewAllButton}
            onPress={onViewAllTransactions}
          >
            <Text style={styles.viewAllButtonText}>
              View all transactions ({totalNotesCount}) →
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SectionBlock({
  title,
  notes,
  categoryNameById,
  openSwipeId,
  deletingNoteId,
  onSwipeStart,
  onOpenSwipe,
  onCloseSwipe,
  onSelectNote,
  onDeleteNote,
}: {
  title: string;
  notes: PurchaseNote[];
  categoryNameById: ReadonlyMap<string, string>;
  openSwipeId: string | null;
  deletingNoteId: string | null;
  onSwipeStart: (noteId: string) => void;
  onOpenSwipe: (noteId: string) => void;
  onCloseSwipe: () => void;
  onSelectNote: (note: PurchaseNote) => void;
  onDeleteNote: (note: PurchaseNote) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {notes.map((note) => (
        <SwipeableNoteCard
          key={note.id}
          note={note}
          categoryNameById={categoryNameById}
          isOpen={openSwipeId === note.id}
          isDeleting={deletingNoteId === note.id}
          onSwipeStart={onSwipeStart}
          onOpen={onOpenSwipe}
          onClose={onCloseSwipe}
          onPress={onSelectNote}
          onDeletePress={onDeleteNote}
        />
      ))}
    </View>
  );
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
  viewAllButton: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: "center",
  },
  viewAllButtonText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
});
