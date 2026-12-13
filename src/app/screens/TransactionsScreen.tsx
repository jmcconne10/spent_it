import React, { useMemo } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { MonarchCategory } from "../../monarch/types.ts";
import type { PurchaseNote } from "../../storage/types.ts";
import { SwipeableNoteCard } from "../components/SwipeableNoteCard.tsx";
import { colors, radii, spacing } from "../theme.ts";
import {
  computeStatusCounts,
  extractAvailableCategories,
  filterTransactions,
  type TransactionFilterState,
  type TransactionStatusFilter,
} from "../transactionFilters.ts";

export interface TransactionsScreenProps {
  notes: PurchaseNote[];
  categories: MonarchCategory[];
  filter: TransactionFilterState;
  onChangeFilter: (next: TransactionFilterState) => void;
  refreshing: boolean;
  captureToast: string | null;
  openSwipeId: string | null;
  deletingNoteId: string | null;
  onOpenSwipeChange: (noteId: string | null) => void;
  onRefresh: () => void;
  onSelectNote: (note: PurchaseNote) => void;
  onDeleteNote: (note: PurchaseNote) => void;
  onQuickAdd: () => void;
}

const STATUS_PILLS: Array<{
  key: Exclude<TransactionStatusFilter, "all">;
  label: string;
}> = [
  { key: "needs_attention", label: "Needs Attention" },
  { key: "waiting", label: "Waiting" },
  { key: "matched", label: "Matched" },
];

export function TransactionsScreen({
  notes,
  categories,
  filter,
  onChangeFilter,
  refreshing,
  captureToast,
  openSwipeId,
  deletingNoteId,
  onOpenSwipeChange,
  onRefresh,
  onSelectNote,
  onDeleteNote,
  onQuickAdd,
}: TransactionsScreenProps) {
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const statusCounts = useMemo(() => computeStatusCounts(notes), [notes]);
  const availableCategories = useMemo(
    () => extractAvailableCategories(notes, categoryNameById),
    [notes, categoryNameById]
  );

  const effectiveCategory =
    filter.category !== null && availableCategories.includes(filter.category)
      ? filter.category
      : null;

  const filteredNotes = useMemo(
    () =>
      filterTransactions(
        notes,
        {
          status: filter.status,
          category: effectiveCategory,
          query: filter.query,
        },
        categoryNameById
      ),
    [notes, filter.status, effectiveCategory, filter.query, categoryNameById]
  );

  const hasActiveFilters =
    filter.status !== "all" ||
    effectiveCategory !== null ||
    filter.query.trim().length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Transactions</Text>
        <Pressable style={styles.addButton} onPress={onQuickAdd}>
          <Text style={styles.addButtonText}>+ Add</Text>
        </Pressable>
      </View>

      {captureToast ? (
        <View style={styles.captureToast}>
          <Text style={styles.captureToastText}>{captureToast}</Text>
        </View>
      ) : null}

      <View style={styles.filterPanel}>
        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            value={filter.query}
            onChangeText={(query) => onChangeFilter({ ...filter, query })}
            placeholder="Search store, note, account, category…"
            placeholderTextColor={colors.textSecondary}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
        </View>

        <View style={styles.statusRow}>
          {STATUS_PILLS.map((pill) => {
            const active = filter.status === pill.key;
            const count = statusCounts[pill.key];
            const isAlert =
              pill.key === "needs_attention" && count > 0 && !active;
            return (
              <Pressable
                key={pill.key}
                style={[
                  styles.chip,
                  active && styles.chipActive,
                  isAlert && styles.chipAlert,
                ]}
                onPress={() =>
                  onChangeFilter({
                    ...filter,
                    status: active ? "all" : pill.key,
                  })
                }
              >
                <Text
                  style={[
                    styles.chipText,
                    active && styles.chipTextActive,
                    isAlert && styles.chipTextAlert,
                  ]}
                  numberOfLines={1}
                >
                  {pill.label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </View>

        {availableCategories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Pressable
              style={[
                styles.catChip,
                effectiveCategory === null && styles.catChipActive,
              ]}
              onPress={() => onChangeFilter({ ...filter, category: null })}
            >
              <Text
                style={[
                  styles.catChipText,
                  effectiveCategory === null && styles.catChipTextActive,
                ]}
              >
                All Categories
              </Text>
            </Pressable>
            {availableCategories.map((cat) => {
              const active = effectiveCategory === cat;
              return (
                <Pressable
                  key={cat}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() =>
                    onChangeFilter({
                      ...filter,
                      category: active ? null : cat,
                    })
                  }
                >
                  <Text
                    style={[
                      styles.catChipText,
                      active && styles.catChipTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        onScrollBeginDrag={() => onOpenSwipeChange(null)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        renderItem={({ item }) => (
          <SwipeableNoteCard
            note={item}
            categoryNameById={categoryNameById}
            isOpen={openSwipeId === item.id}
            isDeleting={deletingNoteId === item.id}
            onSwipeStart={(noteId) => {
              if (openSwipeId && openSwipeId !== noteId) {
                onOpenSwipeChange(null);
              }
            }}
            onOpen={onOpenSwipeChange}
            onClose={() => onOpenSwipeChange(null)}
            onPress={(pressedNote) => {
              onOpenSwipeChange(null);
              onSelectNote(pressedNote);
            }}
            onDeletePress={onDeleteNote}
          />
        )}
        ListEmptyComponent={
          notes.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No transactions logged yet</Text>
              <Text style={styles.emptySubtitle}>
                Say &quot;Hey Siri, log it in Spent It&quot; or tap + Add to
                record a purchase.
              </Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No matching transactions</Text>
              <Text style={styles.emptySubtitle}>
                Try clearing a filter or searching for a different store or
                note.
              </Text>
              {hasActiveFilters ? (
                <Pressable
                  style={styles.resetButton}
                  onPress={() =>
                    onChangeFilter({ status: "all", category: null, query: "" })
                  }
                >
                  <Text style={styles.resetButtonText}>Reset filters</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
      />
    </View>
  );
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
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  addButton: {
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
  filterPanel: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
  },
  searchInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.textPrimary,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    gap: 6,
  },
  chipRow: {
    paddingHorizontal: spacing.lg,
    gap: 8,
  },
  chip: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipAlert: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: colors.accentText,
  },
  chipTextAlert: {
    color: colors.danger,
  },
  catChip: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  catChipActive: {
    backgroundColor: "#E0ECFF",
    borderColor: colors.accent,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textSecondary,
  },
  catChipTextActive: {
    color: colors.accent,
    fontWeight: "600",
  },
  listContent: {
    padding: spacing.lg,
  },
  separator: {
    height: spacing.sm,
  },
  emptyState: {
    paddingVertical: 48,
    alignItems: "center",
    gap: spacing.xs,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: "center",
  },
  resetButton: {
    marginTop: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  resetButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "600",
  },
});
