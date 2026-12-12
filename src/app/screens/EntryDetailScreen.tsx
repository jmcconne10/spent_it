import React, { useEffect, useMemo, useRef, useState } from "react";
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
import { partitionCandidateTransactions } from "../../matcher/candidates.ts";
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
import { formatShortIsoDate } from "../formatDate.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface EntryDetailScreenProps {
  note: PurchaseNote;
  categories: MonarchCategory[];
  excludedAccountIds?: ReadonlyArray<string>;
  monarch: MonarchClient;
  onSaveEdits: (updates: EditNoteUpdates) => Promise<void>;
  onConfirmTie: () => Promise<void>;
  onLinkTransaction: (transactionId: string) => Promise<void>;
  onUnlinkTransaction: () => Promise<void>;
  onRefreshMatched: () => Promise<void>;
  onOpenMonarchTransaction: (transactionId: string) => void;
  onDelete: () => Promise<void>;
  onBack: () => void;
}

const EMPTY_ACCOUNT_IDS: ReadonlyArray<string> = [];

export function EntryDetailScreen({
  note,
  categories,
  excludedAccountIds = EMPTY_ACCOUNT_IDS,
  monarch,
  onSaveEdits,
  onConfirmTie,
  onLinkTransaction,
  onUnlinkTransaction,
  onRefreshMatched,
  onOpenMonarchTransaction,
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
  const [refreshingClaim, setRefreshingClaim] = useState(false);
  const [showTxnPicker, setShowTxnPicker] = useState(
    note.status === "matched_tie" || note.status === "never_matched"
  );
  const [showAllWindowTxns, setShowAllWindowTxns] = useState(
    note.status === "never_matched"
  );
  const [showExcludedAccounts, setShowExcludedAccounts] = useState(false);
  const [candidateTxns, setCandidateTxns] = useState<MonarchTransaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userEditedCategoryRef = useRef(false);

  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  // Keep category selector aligned if live refresh updates primaryCategoryId,
  // unless the user already picked a different category mid-edit.
  useEffect(() => {
    if (!userEditedCategoryRef.current) {
      setCategoryId(note.primaryCategoryId ?? "");
    }
  }, [note.primaryCategoryId]);

  // Live-refresh matched Monarch details when opening a matched/tie entry
  useEffect(() => {
    if (!note.claim) {
      return;
    }
    let cancelled = false;
    setRefreshingClaim(true);
    onRefreshMatched()
      .catch(() => {
        // Cached details remain visible if Monarch refresh fails offline.
      })
      .finally(() => {
        if (!cancelled) {
          setRefreshingClaim(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [note.id, note.claim?.monarchTransactionId]);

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

  function handleConfirmUnlink() {
    Alert.alert(
      "Unlink Wrong Match",
      "Revert this Monarch transaction back to its previous state and keep searching for the real match?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unlink",
          style: "destructive",
          onPress: () => {
            setSaving(true);
            setError(null);
            onUnlinkTransaction()
              .then(onBack)
              .catch((err) =>
                setError(
                  err instanceof Error ? err.message : "Unlink failed."
                )
              )
              .finally(() => setSaving(false));
          },
        },
      ]
    );
  }

  async function handleSelectCandidate(txnId: string) {
    setSaving(true);
    setError(null);
    try {
      await onLinkTransaction(txnId);
      onBack();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to link transaction."
      );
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

  const excludedAccountSet = useMemo(
    () => new Set(excludedAccountIds),
    [excludedAccountIds]
  );
  const tieIdSet = useMemo(
    () => new Set(note.tieCandidateIds),
    [note.tieCandidateIds]
  );

  const { visibleCandidateTxns, excludedTxnCount } = useMemo(() => {
    const visible: MonarchTransaction[] = [];
    let excludedCount = 0;

    for (const txn of candidateTxns) {
      const isProtected =
        txn.id === note.claim?.monarchTransactionId || tieIdSet.has(txn.id);
      const isFromExcluded =
        !isProtected &&
        typeof txn.accountId === "string" &&
        excludedAccountSet.has(txn.accountId);

      if (isFromExcluded) {
        excludedCount++;
        if (showExcludedAccounts) {
          visible.push(txn);
        }
      } else {
        visible.push(txn);
      }
    }

    return { visibleCandidateTxns: visible, excludedTxnCount: excludedCount };
  }, [
    candidateTxns,
    excludedAccountSet,
    note.claim?.monarchTransactionId,
    showExcludedAccounts,
    tieIdSet,
  ]);

  const { possibleMatches, otherTransactions } = partitionCandidateTransactions({
    transactions: visibleCandidateTxns,
    tieCandidateIds: note.tieCandidateIds,
    linkedTransactionId: note.claim?.monarchTransactionId,
    store: note.store,
  });

  const matchedCategoryLabel =
    note.claim?.matchedCategoryName ??
    (note.claim?.matchedCategoryId
      ? (categoryNameById.get(note.claim.matchedCategoryId) ?? "Categorized")
      : note.primaryCategoryId
        ? (categoryNameById.get(note.primaryCategoryId) ?? "Categorized")
        : "Uncategorized");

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

        {note.claim ? (
          <View style={styles.monarchCard}>
            <View style={styles.monarchCardHeader}>
              <Text style={styles.monarchCardTitle}>
                {note.status === "matched_tie"
                  ? "Tentative Monarch Match (Tie)"
                  : "Matched in Monarch"}
              </Text>
              <View style={styles.monarchStatusRow}>
                {refreshingClaim ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : null}
                {note.claim.matchedPending !== undefined ? (
                  <View
                    style={[
                      styles.statusPill,
                      note.claim.matchedPending
                        ? styles.statusPillPending
                        : styles.statusPillPosted,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        note.claim.matchedPending
                          ? styles.statusPillPendingText
                          : styles.statusPillPostedText,
                      ]}
                    >
                      {note.claim.matchedPending ? "Pending" : "Posted"}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.monarchDetailRow}>
              <Text style={styles.monarchMerchant} numberOfLines={1}>
                {note.claim.matchedMerchantName ?? note.store ?? "Transaction"}
              </Text>
              {note.claim.matchedAmount !== undefined ? (
                <Text style={styles.monarchAmount}>
                  ${Math.abs(note.claim.matchedAmount).toFixed(2)}
                </Text>
              ) : null}
            </View>

            <View style={styles.monarchGrid}>
              <Text style={styles.monarchMetaLine}>
                <Text style={styles.monarchMetaLabel}>Account: </Text>
                {note.claim.matchedAccountName ?? "—"}
              </Text>
              <Text style={styles.monarchMetaLine}>
                <Text style={styles.monarchMetaLabel}>Date: </Text>
                {note.claim.matchedDate
                  ? formatShortIsoDate(note.claim.matchedDate)
                  : "—"}
              </Text>
              <Text style={styles.monarchMetaLine}>
                <Text style={styles.monarchMetaLabel}>Category: </Text>
                {matchedCategoryLabel}
              </Text>
            </View>

            <View style={styles.monarchCardActions}>
              <Pressable
                style={styles.openMonarchLinkBtn}
                onPress={() =>
                  onOpenMonarchTransaction(note.claim!.monarchTransactionId)
                }
              >
                <Text style={styles.openMonarchLinkText}>
                  Open in Monarch ↗
                </Text>
              </Pressable>
              <Pressable
                style={styles.unlinkButton}
                disabled={saving}
                onPress={handleConfirmUnlink}
              >
                <Text style={styles.unlinkButtonText}>
                  Unlink (Wrong Match)
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {note.status === "matched_tie" ? (
          <View style={styles.possibleSection}>
            <Text style={styles.possibleTitle}>
              Possible Matches
              {possibleMatches.length > 0 ? ` (${possibleMatches.length})` : ""}
            </Text>
            <Text style={styles.possibleSubtitle}>
              Multiple Monarch transactions could match this entry. Confirm the
              linked one or tap a different transaction to switch.
            </Text>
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
                    err instanceof Error
                      ? err.message
                      : "Failed to confirm tie."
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

            {loadingTxns ? (
              <ActivityIndicator style={{ marginVertical: spacing.sm }} />
            ) : possibleMatches.length === 0 ? (
              <Text style={styles.emptyTxns}>
                Saved tie candidates were not found in this window — use Browse
                All Transactions below to pick one manually.
              </Text>
            ) : (
              <View style={styles.txnList}>
                {possibleMatches.map((txn) => (
                  <CandidateTransactionCard
                    key={txn.id}
                    txn={txn}
                    categoryNameById={categoryNameById}
                    isLinked={note.claim?.monarchTransactionId === txn.id}
                    disabled={saving}
                    onSelect={() => void handleSelectCandidate(txn.id)}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.rawBox}>
          <Text style={styles.label}>Spoken note</Text>
          <Text style={styles.rawText}>{note.rawText}</Text>
        </View>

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
                onPress={() => {
                  userEditedCategoryRef.current = true;
                  setCategoryId(cat.id);
                }}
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
          onPress={() => {
            if (!showTxnPicker) {
              setShowTxnPicker(true);
              setShowAllWindowTxns(note.status === "matched_tie");
            } else if (note.status === "matched_tie") {
              setShowAllWindowTxns((prev) => !prev);
            } else {
              setShowTxnPicker(false);
            }
          }}
        >
          <Text style={styles.pickerToggleText}>
            {note.status === "matched_tie"
              ? showAllWindowTxns
                ? "Hide All Transactions in Window"
                : `Browse All Transactions in Window${otherTransactions.length > 0 ? ` (${otherTransactions.length})` : ""}`
              : showTxnPicker
                ? "Hide Monarch Transactions"
                : note.claim
                  ? "Switch Monarch Transaction"
                  : "Pick Monarch Transaction Manually"}
          </Text>
        </Pressable>

        {showTxnPicker &&
        (note.status !== "matched_tie" || showAllWindowTxns) ? (
          <View style={styles.txnList}>
            {!loadingTxns && excludedTxnCount > 0 ? (
              <Pressable
                style={styles.excludedToggle}
                onPress={() => {
                  const next = !showExcludedAccounts;
                  setShowExcludedAccounts(next);
                  if (next) {
                    setShowAllWindowTxns(true);
                  }
                }}
              >
                <Text style={styles.excludedToggleText}>
                  {showExcludedAccounts
                    ? `Hide excluded accounts (${excludedTxnCount})`
                    : `Show excluded accounts (${excludedTxnCount})`}
                </Text>
              </Pressable>
            ) : null}
            {loadingTxns ? (
              <ActivityIndicator />
            ) : visibleCandidateTxns.length === 0 ? (
              <Text style={styles.emptyTxns}>
                {excludedTxnCount > 0
                  ? "All transactions in this window are from excluded accounts. Tap above to show them."
                  : "No transactions found in the 7-day back / 10-day forward window."}
              </Text>
            ) : note.status === "matched_tie" ? (
              otherTransactions.length === 0 ? (
                <Text style={styles.emptyTxns}>
                  No other transactions found in the 7-day back / 10-day forward
                  window.
                </Text>
              ) : (
                <>
                  <Text style={styles.txnSubheading}>
                    Other Transactions in Window ({otherTransactions.length})
                  </Text>
                  {otherTransactions.map((txn) => (
                    <CandidateTransactionCard
                      key={txn.id}
                      txn={txn}
                      categoryNameById={categoryNameById}
                      isLinked={note.claim?.monarchTransactionId === txn.id}
                      disabled={saving}
                      onSelect={() => void handleSelectCandidate(txn.id)}
                    />
                  ))}
                </>
              )
            ) : (
              <>
                {possibleMatches.length > 0 ? (
                  <>
                    <Text style={styles.txnSubheading}>
                      Possible Matches ({possibleMatches.length})
                    </Text>
                    {possibleMatches.map((txn) => (
                      <CandidateTransactionCard
                        key={txn.id}
                        txn={txn}
                        categoryNameById={categoryNameById}
                        isLinked={note.claim?.monarchTransactionId === txn.id}
                        disabled={saving}
                        onSelect={() => void handleSelectCandidate(txn.id)}
                      />
                    ))}
                  </>
                ) : null}

                {otherTransactions.length > 0 && !showAllWindowTxns ? (
                  <Pressable
                    style={styles.browseAllToggle}
                    onPress={() => setShowAllWindowTxns(true)}
                  >
                    <Text style={styles.browseAllText}>
                      Browse all transactions in window (
                      {otherTransactions.length})
                    </Text>
                  </Pressable>
                ) : null}

                {(showAllWindowTxns || possibleMatches.length === 0) &&
                otherTransactions.length > 0 ? (
                  <>
                    {possibleMatches.length > 0 ? (
                      <Text style={styles.txnSubheading}>
                        Other Transactions in Window ({otherTransactions.length}
                        )
                      </Text>
                    ) : null}
                    {otherTransactions.map((txn) => (
                      <CandidateTransactionCard
                        key={txn.id}
                        txn={txn}
                        categoryNameById={categoryNameById}
                        isLinked={note.claim?.monarchTransactionId === txn.id}
                        disabled={saving}
                        onSelect={() => void handleSelectCandidate(txn.id)}
                      />
                    ))}
                  </>
                ) : null}
              </>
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

function CandidateTransactionCard({
  txn,
  categoryNameById,
  isLinked,
  disabled,
  onSelect,
}: {
  txn: MonarchTransaction;
  categoryNameById: Map<string, string>;
  isLinked: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const categoryName =
    txn.categoryName ??
    (txn.categoryId ? (categoryNameById.get(txn.categoryId) ?? "Categorized") : "Uncategorized");

  const metaParts: string[] = [];
  if (txn.accountName) {
    metaParts.push(txn.accountName);
  }
  metaParts.push(formatShortIsoDate(txn.date));
  metaParts.push(categoryName);

  return (
    <Pressable
      style={[styles.txnRow, isLinked && styles.txnRowLinked]}
      disabled={disabled}
      onPress={onSelect}
    >
      <View style={styles.txnTop}>
        <Text style={styles.txnMerchant} numberOfLines={1}>
          {txn.merchantName || "(No merchant)"}
        </Text>
        <Text style={styles.txnAmount}>
          ${Math.abs(txn.amount).toFixed(2)}
        </Text>
      </View>

      <Text style={styles.txnMeta} numberOfLines={1}>
        {metaParts.join(" • ")}
      </Text>

      {txn.notes.trim() ? (
        <Text style={styles.txnNote} numberOfLines={2}>
          Note: {txn.notes.trim()}
        </Text>
      ) : null}

      {isLinked || txn.pending || txn.tags.length > 0 ? (
        <View style={styles.txnBadgeRow}>
          {isLinked ? (
            <View style={[styles.statusPill, styles.statusPillLinked]}>
              <Text style={[styles.statusPillText, styles.statusPillLinkedText]}>
                Currently linked
              </Text>
            </View>
          ) : null}
          {txn.pending ? (
            <View style={[styles.statusPill, styles.statusPillPending]}>
              <Text
                style={[styles.statusPillText, styles.statusPillPendingText]}
              >
                Pending
              </Text>
            </View>
          ) : null}
          {txn.tags.map((tag) => (
            <View key={tag.id} style={[styles.statusPill, styles.statusPillTag]}>
              <Text style={[styles.statusPillText, styles.statusPillTagText]}>
                {tag.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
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
    gap: 4,
  },
  txnRowLinked: { borderColor: colors.accent, backgroundColor: "#EFF6FF" },
  txnTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  txnMerchant: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
    flex: 1,
  },
  txnAmount: { fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  txnMeta: { fontSize: 13, color: colors.textSecondary },
  txnNote: { fontSize: 12, color: colors.textSecondary, fontStyle: "italic" },
  txnBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  txnSubheading: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  browseAllToggle: {
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
  },
  browseAllText: { color: colors.accent, fontWeight: "600", fontSize: 14 },
  excludedToggle: {
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  excludedToggleText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.accent,
  },
  monarchCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  monarchCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  monarchCardTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: colors.textSecondary,
  },
  monarchStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  statusPillPending: { backgroundColor: colors.warningBg },
  statusPillPosted: { backgroundColor: colors.successBg },
  statusPillLinked: { backgroundColor: "#DBEAFE" },
  statusPillTag: { backgroundColor: colors.surfaceMuted },
  statusPillText: { fontSize: 11, fontWeight: "600" },
  statusPillPendingText: { color: colors.warning },
  statusPillPostedText: { color: colors.success },
  statusPillLinkedText: { color: colors.accent },
  statusPillTagText: { color: colors.textSecondary },
  monarchDetailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  monarchMerchant: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  monarchAmount: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  monarchGrid: { gap: 3, marginTop: 2 },
  monarchMetaLine: { fontSize: 13, color: colors.textPrimary },
  monarchMetaLabel: { color: colors.textSecondary, fontWeight: "600" },
  monarchCardActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  openMonarchLinkBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  openMonarchLinkText: {
    color: colors.accent,
    fontWeight: "600",
    fontSize: 13,
  },
  unlinkButton: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: "center",
  },
  unlinkButtonText: {
    color: colors.danger,
    fontWeight: "600",
    fontSize: 13,
  },
  possibleSection: {
    backgroundColor: colors.dangerBg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  possibleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.danger,
  },
  possibleSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
  },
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
