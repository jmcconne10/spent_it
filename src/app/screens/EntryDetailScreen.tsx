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
import { computeSplitPlan, isSplitParts } from "../../matcher/splitMath.ts";
import type {
  MonarchCategory,
  MonarchClient,
  MonarchTransaction,
} from "../../monarch/types.ts";
import type { PurchaseNote } from "../../storage/types.ts";
import type { EditNoteUpdates } from "../../sync/syncService.ts";
import { formatShortIsoDate } from "../formatDate.ts";
import {
  makeSplitDraftKey,
  parseSplitDraft,
  partsToSplitDraft,
  type SplitDraftRow,
  type SplitRowMode,
} from "../splitDraft.ts";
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
  deleting?: boolean;
  onRequestDelete: (note: PurchaseNote) => void;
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
  deleting = false,
  onRequestDelete,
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
  const initialIsSplit = isSplitParts(note.parts);
  const [splitMode, setSplitMode] = useState(initialIsSplit);
  const [splitRows, setSplitRows] = useState<SplitDraftRow[]>(() =>
    initialIsSplit
      ? partsToSplitDraft(note.parts, note.primaryCategoryId ?? "")
      : []
  );
  const [activeSplitRowKey, setActiveSplitRowKey] = useState<string | null>(
    null
  );
  const [splitCategorySearch, setSplitCategorySearch] = useState("");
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

    let nextParts = undefined;
    if (splitMode) {
      const parsedDraft = parseSplitDraft(splitRows);
      if (!parsedDraft.ok) {
        setError(parsedDraft.error);
        return;
      }
      nextParts = parsedDraft.parts;
    } else if (
      isSplitParts(note.parts) ||
      (note.claim?.appliedSplits && note.claim.appliedSplits.length > 0)
    ) {
      // Collapsed from split back to a single category
      nextParts = categoryId
        ? [
            {
              categoryId,
              amount: parsedAmount,
              description: conciseNote.trim(),
            },
          ]
        : [];
    }

    setSaving(true);
    try {
      await onSaveEdits({
        store: store.trim() || undefined,
        approximateAmount: parsedAmount,
        primaryCategoryId: splitMode ? undefined : categoryId || undefined,
        conciseNote: conciseNote.trim(),
        ...(nextParts !== undefined ? { parts: nextParts } : {}),
      });
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setSaving(false);
    }
  }

  function handleEnterSplitMode() {
    const firstRowKey = makeSplitDraftKey();
    const secondRowKey = makeSplitDraftKey();
    setSplitRows([
      {
        key: firstRowKey,
        categoryId: categoryId || "",
        mode: "amount",
        valueText: "",
        description: conciseNote.trim(),
      },
      {
        key: secondRowKey,
        categoryId: "",
        mode: "rest",
        valueText: "",
        description: "",
      },
    ]);
    setSplitMode(true);
    setActiveSplitRowKey(categoryId ? secondRowKey : firstRowKey);
    setSplitCategorySearch("");
  }

  function handleUpdateSplitRow(
    key: string,
    patch: Partial<Omit<SplitDraftRow, "key">>
  ) {
    setSplitRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function handleAddSplitRow() {
    const newKey = makeSplitDraftKey();
    setSplitRows((prev) => [
      ...prev,
      {
        key: newKey,
        categoryId: "",
        mode: "rest",
        valueText: "",
        description: "",
      },
    ]);
    setActiveSplitRowKey(newKey);
    setSplitCategorySearch("");
  }

  function handleExitSplitMode() {
    const firstWithCategory = splitRows.find((r) => r.categoryId.trim());
    if (firstWithCategory) {
      userEditedCategoryRef.current = true;
      setCategoryId(firstWithCategory.categoryId);
    }
    setSplitRows([]);
    setSplitMode(false);
    setActiveSplitRowKey(null);
  }

  function handleRemoveSplitRow(key: string) {
    const remaining = splitRows.filter((row) => row.key !== key);
    if (remaining.length < 2) {
      const survivor = remaining[0];
      if (survivor?.categoryId) {
        userEditedCategoryRef.current = true;
        setCategoryId(survivor.categoryId);
      }
      setSplitRows([]);
      setSplitMode(false);
      setActiveSplitRowKey(null);
      return;
    }
    setSplitRows(remaining);
    if (activeSplitRowKey === key) {
      setActiveSplitRowKey(null);
    }
  }

  function handleConfirmUnlink() {
    const isAppliedSplit = Boolean(
      note.claim?.appliedSplits && note.claim.appliedSplits.length > 0
    );
    Alert.alert(
      "Unlink Wrong Match",
      isAppliedSplit
        ? "Un-split this Monarch transaction back to its original single charge and keep searching for the real match?"
        : "Revert this Monarch transaction back to its previous state and keep searching for the real match?",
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

  const filteredSplitCategories = categories.filter((c) => {
    const q = splitCategorySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.groupName?.toLowerCase().includes(q) ?? false)
    );
  });

  const splitPreview = useMemo(() => {
    if (!splitMode) {
      return null;
    }
    const parsedDraft = parseSplitDraft(splitRows);
    if (!parsedDraft.ok) {
      return { ok: false as const, text: parsedDraft.error };
    }
    const parsedApprox = amountText.trim()
      ? Number.parseFloat(amountText.trim())
      : null;
    const approxTotal =
      parsedApprox !== null && Number.isFinite(parsedApprox) && parsedApprox > 0
        ? parsedApprox
        : null;
    const referenceAmount =
      note.claim?.matchedAmount !== undefined
        ? note.claim.matchedAmount
        : approxTotal !== null
          ? -approxTotal
          : null;
    if (referenceAmount === null) {
      return null;
    }
    const plan = computeSplitPlan({
      parts: parsedDraft.parts,
      actualAmount: referenceAmount,
      approximateTotal: approxTotal,
    });
    if (!plan.ok) {
      return { ok: false as const, text: plan.reason };
    }
    const label = plan.splits
      .map((line) => {
        const cat = categoryNameById.get(line.categoryId) ?? "Split";
        return `$${Math.abs(line.amount).toFixed(2)} ${cat}`;
      })
      .join(" + ");
    return {
      ok: true as const,
      text:
        note.claim?.matchedAmount !== undefined
          ? `Exact split: ${label}`
          : `Estimated split: ${label}`,
    };
  }, [splitMode, splitRows, amountText, note.claim?.matchedAmount, categories]);

  const appliedSplits = note.claim?.appliedSplits ?? [];
  const hasAppliedSplits = appliedSplits.length > 0;
  const noteHasSplitBreakdown = isSplitParts(note.parts);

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
                  : hasAppliedSplits
                    ? "Split in Monarch"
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
              {hasAppliedSplits ? (
                <View style={styles.appliedSplitsList}>
                  <Text style={styles.monarchMetaLabel}>Applied splits:</Text>
                  {appliedSplits.map((split) => (
                    <View
                      key={split.monarchTransactionId}
                      style={styles.appliedSplitRow}
                    >
                      <Text style={styles.appliedSplitCat} numberOfLines={1}>
                        {split.categoryName ??
                          categoryNameById.get(split.categoryId) ??
                          "Split"}
                        {split.appliedNote ? ` — ${split.appliedNote}` : ""}
                      </Text>
                      <Text style={styles.appliedSplitAmount}>
                        ${Math.abs(split.amount).toFixed(2)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.monarchMetaLine}>
                  <Text style={styles.monarchMetaLabel}>Category: </Text>
                  {matchedCategoryLabel}
                </Text>
              )}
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
                {noteHasSplitBreakdown && !hasAppliedSplits
                  ? "Confirm & Split Transaction in Monarch"
                  : "Confirm Linked Transaction (Clear Needs Review)"}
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

        <View style={styles.categoryHeaderRow}>
          <Text style={styles.label}>
            {splitMode ? "Split Breakdown" : "Category"}
          </Text>
          {splitMode ? (
            <Pressable
              style={styles.splitActionBtn}
              onPress={handleExitSplitMode}
            >
              <Text style={styles.splitActionBtnText}>Use single category</Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.splitActionBtn}
              onPress={handleEnterSplitMode}
            >
              <Text style={styles.splitActionBtnText}>+ Split</Text>
            </Pressable>
          )}
        </View>

        {splitMode ? (
          <View style={styles.splitEditor}>
            {splitRows.map((row, index) => {
              const rowCatName = row.categoryId
                ? (categoryNameById.get(row.categoryId) ?? "Select category")
                : "Select category…";
              const isPickerOpen = activeSplitRowKey === row.key;
              const modes: Array<{ id: SplitRowMode; label: string }> = [
                { id: "amount", label: "$" },
                { id: "percentage", label: "%" },
                { id: "rest", label: "Rest" },
              ];
              return (
                <View key={row.key} style={styles.splitRowCard}>
                  <View style={styles.splitRowTop}>
                    <Pressable
                      style={styles.splitCatBtn}
                      onPress={() => {
                        setActiveSplitRowKey(isPickerOpen ? null : row.key);
                        setSplitCategorySearch("");
                      }}
                    >
                      <Text
                        style={[
                          styles.splitCatBtnText,
                          !row.categoryId && styles.splitCatPlaceholder,
                        ]}
                        numberOfLines={1}
                      >
                        {index + 1}. {rowCatName}
                      </Text>
                      <Text style={styles.splitCatChevron}>
                        {isPickerOpen ? "▲" : "▼"}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.splitRemoveBtn}
                      onPress={() => handleRemoveSplitRow(row.key)}
                    >
                      <Text style={styles.splitRemoveBtnText}>×</Text>
                    </Pressable>
                  </View>

                  {isPickerOpen ? (
                    <View style={styles.inlineCatPicker}>
                      <TextInput
                        style={styles.input}
                        value={splitCategorySearch}
                        onChangeText={setSplitCategorySearch}
                        placeholder="Search categories…"
                        placeholderTextColor={colors.textSecondary}
                      />
                      <View style={styles.categoryList}>
                        {filteredSplitCategories.slice(0, 8).map((cat) => {
                          const selected = cat.id === row.categoryId;
                          return (
                            <Pressable
                              key={cat.id}
                              style={[
                                styles.categoryRow,
                                selected && styles.categoryRowSelected,
                              ]}
                              onPress={() => {
                                handleUpdateSplitRow(row.key, {
                                  categoryId: cat.id,
                                });
                                setActiveSplitRowKey(null);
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
                                <Text style={styles.categoryGroup}>
                                  {cat.groupName}
                                </Text>
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.splitModeRow}>
                    <View style={styles.splitModePills}>
                      {modes.map((m) => {
                        const active = row.mode === m.id;
                        return (
                          <Pressable
                            key={m.id}
                            style={[
                              styles.splitModePill,
                              active && styles.splitModePillActive,
                            ]}
                            onPress={() =>
                              handleUpdateSplitRow(row.key, {
                                mode: m.id,
                                valueText: m.id === "rest" ? "" : row.valueText,
                              })
                            }
                          >
                            <Text
                              style={[
                                styles.splitModePillText,
                                active && styles.splitModePillTextActive,
                              ]}
                            >
                              {m.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {row.mode !== "rest" ? (
                      <TextInput
                        style={[styles.input, styles.splitValueInput]}
                        value={row.valueText}
                        onChangeText={(val) =>
                          handleUpdateSplitRow(row.key, { valueText: val })
                        }
                        keyboardType="decimal-pad"
                        placeholder={row.mode === "amount" ? "40" : "50"}
                        placeholderTextColor={colors.textSecondary}
                      />
                    ) : (
                      <Text style={styles.restHint}>
                        Remainder of charge
                      </Text>
                    )}
                  </View>

                  <TextInput
                    style={styles.input}
                    value={row.description}
                    onChangeText={(val) =>
                      handleUpdateSplitRow(row.key, { description: val })
                    }
                    placeholder="Note for this split line (optional)"
                    placeholderTextColor={colors.textSecondary}
                  />
                </View>
              );
            })}

            {splitPreview ? (
              <View
                style={[
                  styles.splitPreviewBox,
                  !splitPreview.ok && styles.splitPreviewBoxError,
                ]}
              >
                <Text
                  style={[
                    styles.splitPreviewText,
                    !splitPreview.ok && styles.splitPreviewTextError,
                  ]}
                >
                  {splitPreview.text}
                </Text>
              </View>
            ) : null}

            <Pressable style={styles.addSplitBtn} onPress={handleAddSplitRow}>
              <Text style={styles.addSplitBtnText}>+ Add split line</Text>
            </Pressable>
          </View>
        ) : (
          <>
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
          </>
        )}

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
          disabled={saving || deleting}
          onPress={() => onRequestDelete(note)}
        >
          <Text style={styles.deleteButtonText}>
            {deleting ? "Deleting…" : "Delete Entry"}
          </Text>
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
  appliedSplitsList: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 4,
  },
  appliedSplitRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  appliedSplitCat: {
    fontSize: 13,
    color: colors.textPrimary,
    flex: 1,
  },
  appliedSplitAmount: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  categoryHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  splitActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  splitActionBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.accent,
  },
  splitEditor: {
    gap: spacing.sm,
  },
  splitRowCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  splitRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  splitCatBtn: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
  },
  splitCatBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    flex: 1,
  },
  splitCatPlaceholder: {
    color: colors.textSecondary,
    fontWeight: "500",
  },
  splitCatChevron: {
    fontSize: 11,
    color: colors.textSecondary,
    marginLeft: spacing.xs,
  },
  splitRemoveBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  splitRemoveBtnText: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.danger,
    lineHeight: 20,
  },
  inlineCatPicker: {
    gap: spacing.xs,
  },
  splitModeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  splitModePills: {
    flexDirection: "row",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    padding: 2,
    gap: 2,
  },
  splitModePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  splitModePillActive: {
    backgroundColor: colors.accent,
  },
  splitModePillText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  splitModePillTextActive: {
    color: colors.accentText,
  },
  splitValueInput: {
    flex: 1,
  },
  restHint: {
    flex: 1,
    fontSize: 13,
    fontStyle: "italic",
    color: colors.textSecondary,
    paddingHorizontal: spacing.xs,
  },
  splitPreviewBox: {
    backgroundColor: colors.successBg,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  splitPreviewBoxError: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
  },
  splitPreviewText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.success,
  },
  splitPreviewTextError: {
    color: colors.danger,
  },
  addSplitBtn: {
    paddingVertical: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  addSplitBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.accent,
  },
});
