import React, { useEffect, useMemo, useState } from "react";
import {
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
import { NoteCard } from "../components/NoteCard.tsx";
import { colors, radii, spacing } from "../theme.ts";
import {
  computeStatusCounts,
  extractAvailableCategories,
  filterTransactions,
  type TransactionStatusFilter,
} from "../transactionFilters.ts";

export interface TransactionsScreenProps {
  notes: PurchaseNote[];
  categories: MonarchCategory[];
  refreshing: boolean;
  captureToast: string | null;
  onRefresh: () => void;
  onSelectNote: (note: PurchaseNote) => void;
  onQuickAdd: () => void;
  onOpenMonarch: () => void;
}

const STATUS_PILLS: Array<{ key: TransactionStatusFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "needs_attention", label: "Needs Attention" },
  { key: "waiting", label: "Waiting" },
  { key: "matched", label: "Matched" },
];

export function TransactionsScreen({
  notes,
  categories,
  refreshing,
  captureToast,
  onRefresh,
  onSelectNote,
  onQuickAdd,
  onOpenMonarch,
}: TransactionsScreenProps) {
  const [statusFilter, setStatusFilter] =
    useState<TransactionStatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const statusCounts = useMemo(() => computeStatusCounts(notes), [notes]);
  const availableCategories = useMemo(
    () => extractAvailableCategories(notes, categoryNameById),
    [notes, categoryNameById]
  );

  useEffect(() => {
    if (
      categoryFilter !== null &&
      !availableCategories.includes(categoryFilter)
    ) {
      setCategoryFilter(null);
    }
  }, [availableCategories, categoryFilter]);

  const filteredNotes = useMemo(
    () =>
      filterTransactions(
        notes,
        { status: statusFilter, category: categoryFilter, query },
        categoryNameById
      ),
    [notes, statusFilter, categoryFilter, query, categoryNameById]
  );

  const hasActiveFilters =
    statusFilter !== "all" ||
    categoryFilter !== null ||
    query.trim().length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <Text style={styles.headerTitle}>Transactions</Text>
          <Pressable style={styles.monarchButton} onPress={onOpenMonarch}>
            <Text style={styles.monarchButtonText}>Monarch ↗</Text>
          </Pressable>
        </View>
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
            value={query}
            onChangeText={setQuery}
            placeholder="Search store, note, account, category…"
            placeholderTextColor={colors.textSecondary}
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable
              style={styles.clearButton}
              onPress={() => setQuery("")}
              hitSlop={8}
            >
              <Text style={styles.clearButtonText}>Clear</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {STATUS_PILLS.map((pill) => {
            const active = statusFilter === pill.key;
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
                onPress={() => setStatusFilter(pill.key)}
              >
                <Text
                  style={[
                    styles.chipText,
                    active && styles.chipTextActive,
                    isAlert && styles.chipTextAlert,
                  ]}
                >
                  {pill.label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {availableCategories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Pressable
              style={[
                styles.catChip,
                categoryFilter === null && styles.catChipActive,
              ]}
              onPress={() => setCategoryFilter(null)}
            >
              <Text
                style={[
                  styles.catChipText,
                  categoryFilter === null && styles.catChipTextActive,
                ]}
              >
                All Categories
              </Text>
            </Pressable>
            {availableCategories.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <Pressable
                  key={cat}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => setCategoryFilter(active ? null : cat)}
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

      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {notes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No transactions logged yet</Text>
            <Text style={styles.emptySubtitle}>
              Say &quot;Hey Siri, log it in Spent It&quot; or tap + Add to
              record a purchase.
            </Text>
          </View>
        ) : filteredNotes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No matching transactions</Text>
            <Text style={styles.emptySubtitle}>
              Try clearing a filter or searching for a different store or note.
            </Text>
            {hasActiveFilters ? (
              <Pressable
                style={styles.resetButton}
                onPress={() => {
                  setStatusFilter("all");
                  setCategoryFilter(null);
                  setQuery("");
                }}
              >
                <Text style={styles.resetButtonText}>Reset filters</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          filteredNotes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              categoryNameById={categoryNameById}
              onPress={onSelectNote}
            />
          ))
        )}
      </ScrollView>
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
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.textPrimary,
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
    gap: spacing.sm,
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
  clearButton: {
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  clearButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "600",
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
    paddingHorizontal: 12,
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
    fontSize: 13,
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
    gap: spacing.sm,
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
