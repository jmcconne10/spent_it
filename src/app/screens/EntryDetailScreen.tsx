import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  MATCH_WINDOW_DAYS_BACK,
  MATCH_WINDOW_DAYS_FORWARD,
} from "../../matcher/matchNote.ts";
import type {
  MonarchCategory,
  MonarchClient,
  MonarchTransaction,
} from "../../monarch/types.ts";
import type { PurchaseNote } from "../../storage/types.ts";
import type { EditNoteUpdates } from "../../sync/syncService.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface EntryDetailScreenProps {
  note: PurchaseNote;
  categories: MonarchCategory[];
  monarch: MonarchClient;
  onSaveEdits: (updates: EditNoteUpdates) => Promise<void>;
  onConfirmTie: () => Promise<void>;
  onLinkTransaction: (transactionId: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onBack: () => void;
}

export function EntryDetailScreen({
  note,
  categories,
  monarch,
  onSaveEdits,
  onConfirmTie,
  onLinkTransaction,
  onDelete,
  onBack,
}: EntryDetailScreenProps) {
  const [store, setStore] = useState(note.store ?? "");
  const [amountText, setAmountText] = useState(
    note.approximateAmount !== null ? String(note.approximateAmount) : ""
  );
  const [categoryId, setCategoryId] = useState(note.primaryCategoryId ?? "");
  const [categorySearch, setCategorySearch] = useState("");
  const [conciseNote, setConciseNote] = useState(
    note.conciseNote ?? note.rawText
  );
  const [saving, setSaving] = useState(false);
  const [showTxnPicker, setShowTxnPicker] = useState(
    note.status === "matched_tie" || note.status === "never_matched"
  );
  const [candidateTxns, setCandidateTxns] = useState<MonarchTransaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!showTxnPicker) {
      return;
    }
    let cancelled = false;
    setLoadingTxns(true);

    const anchor = (note.purchasedAt ?? note.capturedAt).slice(0, 10);
    const [y, m, d] = anchor.split("-").map(Number);
    const anchorMs = Date.UTC(y!, m! - 1, d!);
    const dayMs = 24 * 60 * 60 * 1000;
    const startDate = new Date(anchorMs - MATCH_WINDOW_DAYS_BACK * dayMs)
      .toISOString()
      .slice(0, 10);
    const endDate = new Date(anchorMs + MATCH_WINDOW_DAYS_FORWARD * dayMs)
      .toISOString()
      .slice(0, 10);

    monarch
      .getTransactions({ startDate, endDate })
      .then((txns) => {
        if (!cancelled) {
          setCandidateTxns(txns);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load transactions."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTxns(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showTxnPicker, note.id, note.purchasedAt, note.capturedAt, monarch]);

  async function handleSave() {
    setError(null);
    const parsedAmount = amountText.trim()
      ? Number.parseFloat(amountText.trim())
      : null;
    if (
      amountText.trim() &&
      (parsedAmount === null || Number.isNaN(parsedAmount) || parsedAmount <= 0)
    ) {
      setError("Amount must be a positive number or blank.");
      return;
    }

    setSaving(true);
    try {
      await onSaveEdits({
        store: store.trim() || undefined,
        approximateAmount: parsedAmount,
        primaryCategoryId: categoryId || undefined,
        conciseNote: conciseNote.trim(),
      });
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setSaving(false);
    }
  }

  function handleConfirmDelete() {
    Alert.alert(
      "Delete Entry",
      note.claim
        ? "This will delete the note and revert the linked Monarch transaction back to its pre-claim category, note, and tags."
        : "Delete this purchase note?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setSaving(true);
            onDelete()
              .then(onBack)
              .catch((err) =>
                setError(
                  err instanceof Error ? err.message : "Delete failed."
                )
              )
              .finally(() => setSaving(false));
          },
        },
      ]
    );
  }

  const filteredCategories = categories.filter((c) => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.groupName?.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Purchase Note</Text>
        <Pressable disabled={saving} onPress={handleSave}>
          <Text style={styles.saveText}>{saving ? "Saving…" : "Save"}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {note.parseError ? (
          <View style={styles.alertBox}>
            <Text style={styles.alertText}>{note.parseError}</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.alertBox}>
            <Text style={styles.alertText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.rawBox}>
          <Text style={styles.label}>Spoken note</Text>
          <Text style={styles.rawText}>{note.rawText}</Text>
        </View>

        {note.status === "matched_tie" ? (
          <Pressable
            style={styles.confirmTieButton}
            disabled={saving}
            onPress={async () => {
              setSaving(true);
              try {
                await onConfirmTie();
                onBack();
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Failed to confirm tie."
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            <Text style={styles.confirmTieText}>
              Confirm Linked Transaction (Clear Needs Review)
            </Text>
          </Pressable>
        ) : null}

        <Text style={styles.label}>Store</Text>
        <TextInput
          style={styles.input}
          value={store}
          onChangeText={setStore}
          placeholder="Store name"
          placeholderTextColor={colors.textSecondary}
        />

        <Text style={styles.label}>Approximate amount ($)</Text>
        <TextInput
          style={styles.input}
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          placeholder="Optional"
          placeholderTextColor={colors.textSecondary}
        />

        <Text style={styles.label}>Monarch note</Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={conciseNote}
          onChangeText={setConciseNote}
          multiline
          placeholder="Note written to Monarch"
          placeholderTextColor={colors.textSecondary}
        />

        <Text style={styles.label}>Category</Text>
        <TextInput
          style={styles.input}
          value={categorySearch}
          onChangeText={setCategorySearch}
          placeholder="Filter Monarch categories..."
          placeholderTextColor={colors.textSecondary}
        />
        <View style={styles.categoryList}>
          {filteredCategories.slice(0, 12).map((cat) => {
            const selected = cat.id === categoryId;
            return (
              <Pressable
                key={cat.id}
                style={[
                  styles.categoryRow,
                  selected && styles.categoryRowSelected,
                ]}
                onPress={() => setCategoryId(cat.id)}
              >
                <Text
                  style={[
                    styles.categoryName,
                    selected && styles.categoryNameSelected,
                  ]}
                >
                  {cat.name}
                </Text>
                {cat.groupName ? (
                  <Text style={styles.categoryGroup}>{cat.groupName}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={styles.pickerToggle}
          onPress={() => setShowTxnPicker((prev) => !prev)}
        >
          <Text style={styles.pickerToggleText}>
            {note.claim
              ? "Switch Monarch Transaction"
              : "Pick Monarch Transaction Manually"}
          </Text>
        </Pressable>

        {showTxnPicker ? (
          <View style={styles.txnList}>
            {loadingTxns ? (
              <ActivityIndicator />
            ) : candidateTxns.length === 0 ? (
              <Text style={styles.emptyTxns}>
                No transactions found in the 7-day back / 10-day forward window.
              </Text>
            ) : (
              candidateTxns.map((txn) => {
                const isLinked =
                  note.claim?.monarchTransactionId === txn.id;
                return (
                  <Pressable
                    key={txn.id}
                    style={[styles.txnRow, isLinked && styles.txnRowLinked]}
                    disabled={saving}
                    onPress={async () => {
                      setSaving(true);
                      try {
                        await onLinkTransaction(txn.id);
                        onBack();
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : "Failed to link transaction."
                        );
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    <View style={styles.txnTop}>
                      <Text style={styles.txnMerchant}>
                        {txn.merchantName || "(No merchant)"}
                      </Text>
                      <Text style={styles.txnAmount}>
                        ${Math.abs(txn.amount).toFixed(2)}
                      </Text>
                    </View>
                    <Text style={styles.txnMeta}>
                      {txn.date}
                      {txn.pending ? " • Pending" : ""}
                      {isLinked ? " • Currently linked" : ""}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        <Pressable
          style={styles.deleteButton}
          disabled={saving}
          onPress={handleConfirmDelete}
        >
          <Text style={styles.deleteButtonText}>Delete Entry</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  headerTitle: { fontSize: 17, fontWeight: "700", color: colors.textPrimary },
  backText: { fontSize: 16, color: colors.accent },
  saveText: { fontSize: 16, fontWeight: "600", color: colors.accent },
  content: { padding: spacing.lg, gap: spacing.sm },
  alertBox: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  alertText: { color: colors.danger, fontSize: 14 },
  rawBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rawText: { color: colors.textPrimary, fontSize: 14, marginTop: 4 },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.textPrimary,
  },
  multilineInput: { minHeight: 72, textAlignVertical: "top" },
  confirmTieButton: {
    backgroundColor: colors.success,
    borderRadius: radii.sm,
    paddingVertical: 12,
    alignItems: "center",
    marginVertical: spacing.xs,
  },
  confirmTieText: {
    color: colors.accentText,
    fontWeight: "600",
    fontSize: 14,
  },
  categoryList: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  categoryRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  categoryRowSelected: { backgroundColor: "#EFF6FF" },
  categoryName: { fontSize: 15, color: colors.textPrimary },
  categoryNameSelected: { fontWeight: "700", color: colors.accent },
  categoryGroup: { fontSize: 13, color: colors.textSecondary },
  pickerToggle: {
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.sm,
    paddingVertical: 12,
    alignItems: "center",
  },
  pickerToggleText: { color: colors.accent, fontWeight: "600", fontSize: 15 },
  txnList: { gap: spacing.xs, marginTop: spacing.xs },
  emptyTxns: { color: colors.textSecondary, fontSize: 14, padding: spacing.sm },
  txnRow: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  txnRowLinked: { borderColor: colors.accent, backgroundColor: "#EFF6FF" },
  txnTop: { flexDirection: "row", justifyContent: "space-between" },
  txnMerchant: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  txnAmount: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  txnMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  deleteButton: {
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
    paddingVertical: 14,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: "center",
  },
  deleteButtonText: { color: colors.danger, fontWeight: "600", fontSize: 15 },
});
