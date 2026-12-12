import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  formatAccountDisplayName,
  partitionVisibleAccounts,
} from "../../monarch/accounts.ts";
import type { MonarchAccount } from "../../monarch/types.ts";
import type {
  MotivationSettings,
  ThirtyDayMetrics,
} from "../../motivation/types.ts";
import type { ParserEngine } from "../../parser/types.ts";
import type { LogEntry } from "../debugLog.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface SettingsScreenProps {
  userEmail: string | null;
  defaultTagName: string | null;
  tagOverride: string | null;
  activeEngine: ParserEngine;
  baseCategoryGuide: string;
  logs: LogEntry[];
  motivationSettings: MotivationSettings;
  confirmBeforeDelete: boolean;
  accounts: MonarchAccount[];
  excludedAccountIds: string[];
  onSaveConfirmBeforeDelete: (next: boolean) => Promise<void>;
  onToggleExcludedAccount: (
    accountId: string,
    enabled: boolean
  ) => Promise<void>;
  onSaveMotivationSettings: (next: MotivationSettings) => Promise<void>;
  onLoadThirtyDayMetrics: () => Promise<ThirtyDayMetrics>;
  onSaveTagOverride: (next: string | null) => Promise<void>;
  onImportBaseGuide: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsScreen({
  userEmail,
  defaultTagName,
  tagOverride,
  activeEngine,
  baseCategoryGuide,
  logs,
  motivationSettings,
  confirmBeforeDelete,
  accounts,
  excludedAccountIds,
  onSaveConfirmBeforeDelete,
  onToggleExcludedAccount,
  onSaveMotivationSettings,
  onLoadThirtyDayMetrics,
  onSaveTagOverride,
  onImportBaseGuide,
  onSignOut,
}: SettingsScreenProps) {
  const [tagInput, setTagInput] = useState(tagOverride ?? "");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [targetInput, setTargetInput] = useState(
    String(motivationSettings.clearMonthTargetPercent)
  );
  const [minAmountInput, setMinAmountInput] = useState(
    String(motivationSettings.minEligibleAmount)
  );
  const [merchantInput, setMerchantInput] = useState("");
  const [metricsExpanded, setMetricsExpanded] = useState(false);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metrics, setMetrics] = useState<ThirtyDayMetrics | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [showOtherAccounts, setShowOtherAccounts] = useState(false);

  const { spending: spendingAccounts, other: otherAccounts } = useMemo(
    () => partitionVisibleAccounts(accounts),
    [accounts]
  );
  const excludedAccountSet = useMemo(
    () => new Set(excludedAccountIds),
    [excludedAccountIds]
  );

  const handleToggleAccount = async (
    account: MonarchAccount,
    enabled: boolean
  ) => {
    try {
      await onToggleExcludedAccount(account.id, enabled);
      setStatusMessage(
        enabled
          ? `Enabled matching for ${account.displayName}.`
          : `Excluded ${account.displayName} from matching on this phone.`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Could not update account setting."
      );
    }
  };

  const loadMetrics = async () => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const loaded = await onLoadThirtyDayMetrics();
      setMetrics(loaded);
    } catch (err) {
      setMetricsError(
        err instanceof Error ? err.message : "Could not load metrics."
      );
    } finally {
      setMetricsLoading(false);
    }
  };

  const handleToggleMetrics = () => {
    const next = !metricsExpanded;
    setMetricsExpanded(next);
    if (next && !metrics && !metricsLoading) {
      void loadMetrics();
    }
  };

  const handleSaveThresholds = async () => {
    const parsedTarget = Number(targetInput.trim());
    const parsedMin = Number(minAmountInput.trim());
    const nextTarget =
      Number.isFinite(parsedTarget) && parsedTarget >= 10 && parsedTarget <= 100
        ? Math.round(parsedTarget)
        : motivationSettings.clearMonthTargetPercent;
    const nextMin =
      Number.isFinite(parsedMin) && parsedMin >= 0
        ? Math.round(parsedMin * 100) / 100
        : motivationSettings.minEligibleAmount;
    setTargetInput(String(nextTarget));
    setMinAmountInput(String(nextMin));
    await onSaveMotivationSettings({
      ...motivationSettings,
      clearMonthTargetPercent: nextTarget,
      minEligibleAmount: nextMin,
    });
    setStatusMessage("Clear Month preferences saved.");
  };

  const handleAddExcludedMerchant = async () => {
    const trimmed = merchantInput.trim();
    if (!trimmed) {
      return;
    }
    const exists = motivationSettings.excludedMerchants.some(
      (m) => m.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setMerchantInput("");
      return;
    }
    await onSaveMotivationSettings({
      ...motivationSettings,
      excludedMerchants: [...motivationSettings.excludedMerchants, trimmed],
    });
    setMerchantInput("");
    setStatusMessage(`Excluded "${trimmed}" from Clear Month.`);
  };

  const handleRemoveExcludedMerchant = async (merchant: string) => {
    await onSaveMotivationSettings({
      ...motivationSettings,
      excludedMerchants: motivationSettings.excludedMerchants.filter(
        (m) => m !== merchant
      ),
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.rootHeaderTitle}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Monarch Account</Text>
          <Text style={styles.valueText}>{userEmail ?? "Signed in"}</Text>
          <Text style={styles.subLabel}>Active Parsing Engine</Text>
          <Text style={styles.valueText}>
            {activeEngine === "apple"
              ? "Apple Intelligence (On-Device Foundation Models)"
              : "Gemini (Firebase AI Logic + App Check)"}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Matching Accounts (This Phone)</Text>
          <Text style={styles.helperText}>
            Only checked accounts can auto-match notes from this phone. Turn off
            solo cards belonging to the other spouse — shared cards stay checked
            on both phones. Does not affect the shared Clear Month ring.
          </Text>
          {spendingAccounts.length === 0 && otherAccounts.length === 0 ? (
            <Text style={styles.helperText}>
              Pull to refresh on Home to load your Monarch accounts.
            </Text>
          ) : (
            <>
              {spendingAccounts.map((acc) => (
                <AccountToggleRow
                  key={acc.id}
                  account={acc}
                  enabled={!excludedAccountSet.has(acc.id)}
                  onToggle={(val) => void handleToggleAccount(acc, val)}
                />
              ))}
              {otherAccounts.length > 0 ? (
                <>
                  <Pressable
                    style={styles.otherAccountsToggle}
                    onPress={() => setShowOtherAccounts((prev) => !prev)}
                  >
                    <Text style={styles.collapsibleChevron}>
                      {showOtherAccounts
                        ? `Hide other accounts (${otherAccounts.length})`
                        : `Show other accounts (${otherAccounts.length})`}
                    </Text>
                  </Pressable>
                  {showOtherAccounts
                    ? otherAccounts.map((acc) => (
                        <AccountToggleRow
                          key={acc.id}
                          account={acc}
                          enabled={!excludedAccountSet.has(acc.id)}
                          onToggle={(val) => void handleToggleAccount(acc, val)}
                        />
                      ))
                    : null}
                </>
              ) : null}
            </>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>App Preferences</Text>
          <View style={styles.toggleRow}>
            <View style={styles.toggleLabelBlock}>
              <Text style={styles.toggleTitle}>Confirm before deleting</Text>
              <Text style={styles.helperText}>
                Ask before deleting an entry or reverting a matched Monarch
                transaction.
              </Text>
            </View>
            <Switch
              value={confirmBeforeDelete}
              onValueChange={async (val) => {
                try {
                  await onSaveConfirmBeforeDelete(val);
                  setStatusMessage(
                    val
                      ? "Delete confirmations turned on."
                      : "Delete confirmations turned off."
                  );
                } catch (err) {
                  setStatusMessage(
                    err instanceof Error
                      ? err.message
                      : "Could not save delete confirmation preference."
                  );
                }
              }}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Clear Month & Noted Weeks</Text>
          <Text style={styles.helperText}>
            The ring counts household card purchases noted by either of you.
            Bills, subscriptions and transfers never count. Your weekly run
            counts only your notes and stays on your phone.
          </Text>

          <View style={styles.toggleRow}>
            <View style={styles.toggleLabelBlock}>
              <Text style={styles.toggleTitle}>Show weekly run</Text>
              <Text style={styles.helperText}>
                Turn off to show only the shared Clear Month ring.
              </Text>
            </View>
            <Switch
              value={motivationSettings.showWeeklyRun}
              onValueChange={async (val) => {
                await onSaveMotivationSettings({
                  ...motivationSettings,
                  showWeeklyRun: val,
                });
                setStatusMessage(
                  val
                    ? "Weekly run is now shown."
                    : "Weekly run hidden. Keeping the shared ring."
                );
              }}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleLabelBlock}>
              <Text style={styles.toggleTitle}>Capture confirmation</Text>
              <Text style={styles.helperText}>
                Show a brief one-line &quot;Noted&quot; confirmation after saving.
              </Text>
            </View>
            <Switch
              value={motivationSettings.showCaptureConfirmation}
              onValueChange={async (val) => {
                await onSaveMotivationSettings({
                  ...motivationSettings,
                  showCaptureConfirmation: val,
                });
                setStatusMessage(
                  val
                    ? "Capture confirmations enabled."
                    : "Capture confirmations muted."
                );
              }}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleLabelBlock}>
              <Text style={styles.toggleTitle}>
                Include online orders (Amazon)
              </Text>
              <Text style={styles.helperText}>
                Counts online retail purchases in the Clear Month ring.
              </Text>
            </View>
            <Switch
              value={motivationSettings.includeOnlineMerchants}
              onValueChange={async (val) => {
                await onSaveMotivationSettings({
                  ...motivationSettings,
                  includeOnlineMerchants: val,
                });
                setStatusMessage("Updated online orders setting.");
              }}
            />
          </View>

          <View style={styles.inlineFields}>
            <View style={styles.halfField}>
              <Text style={styles.subLabel}>Monthly goal (%)</Text>
              <TextInput
                style={styles.input}
                value={targetInput}
                onChangeText={setTargetInput}
                keyboardType="number-pad"
                placeholder="80"
                placeholderTextColor={colors.textSecondary}
              />
            </View>
            <View style={styles.halfField}>
              <Text style={styles.subLabel}>Minimum purchase ($)</Text>
              <TextInput
                style={styles.input}
                value={minAmountInput}
                onChangeText={setMinAmountInput}
                keyboardType="decimal-pad"
                placeholder="5"
                placeholderTextColor={colors.textSecondary}
              />
            </View>
          </View>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => void handleSaveThresholds()}
          >
            <Text style={styles.secondaryButtonText}>Save Ring Goals</Text>
          </Pressable>

          <Text style={styles.subLabel}>Excluded merchants (never count)</Text>
          <View style={styles.merchantInputRow}>
            <TextInput
              style={[styles.input, styles.merchantTextInput]}
              value={merchantInput}
              onChangeText={setMerchantInput}
              placeholder="e.g. ComEd, State Farm"
              placeholderTextColor={colors.textSecondary}
              onSubmitEditing={() => void handleAddExcludedMerchant()}
            />
            <Pressable
              style={styles.addChipButton}
              onPress={() => void handleAddExcludedMerchant()}
            >
              <Text style={styles.addChipButtonText}>Add</Text>
            </Pressable>
          </View>
          {motivationSettings.excludedMerchants.length > 0 ? (
            <View style={styles.chipList}>
              {motivationSettings.excludedMerchants.map((merchant) => (
                <Pressable
                  key={merchant}
                  style={styles.chip}
                  onPress={() => void handleRemoveExcludedMerchant(merchant)}
                >
                  <Text style={styles.chipText}>{merchant} ✕</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Per-Person Monarch Tag</Text>
          <Text style={styles.helperText}>
            Auto-derived from your Monarch profile (
            {defaultTagName ?? "e.g. Robin's note"}). Leave blank to use the
            automatic tag.
          </Text>
          <TextInput
            style={styles.input}
            value={tagInput}
            onChangeText={setTagInput}
            placeholder={defaultTagName ?? "Auto-derived tag"}
            placeholderTextColor={colors.textSecondary}
          />
          <Pressable
            style={styles.primaryButton}
            onPress={async () => {
              await onSaveTagOverride(tagInput.trim() || null);
              setStatusMessage("Tag preference saved.");
            }}
          >
            <Text style={styles.primaryButtonText}>Save Tag Preference</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Base Category Guide</Text>
          <Text style={styles.helperText}>
            Markdown guide sent to the parser alongside your real Monarch
            categories.
          </Text>
          <Pressable
            style={styles.secondaryButton}
            onPress={async () => {
              setStatusMessage(null);
              try {
                await onImportBaseGuide();
                setStatusMessage("Imported updated base category guide.");
              } catch (err) {
                setStatusMessage(
                  err instanceof Error ? err.message : "Import failed."
                );
              }
            }}
          >
            <Text style={styles.secondaryButtonText}>
              Import Base Category Guide (.md)
            </Text>
          </Pressable>
          <View style={styles.guidePreview}>
            <Text style={styles.guideText}>{baseCategoryGuide}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Pressable
            style={styles.collapsibleHeader}
            onPress={handleToggleMetrics}
          >
            <Text style={styles.sectionLabel}>30-Day Habit Metrics</Text>
            <Text style={styles.collapsibleChevron}>
              {metricsExpanded ? "Hide" : "Show"}
            </Text>
          </Pressable>
          {metricsExpanded ? (
            <View style={styles.metricsBody}>
              {metricsLoading ? (
                <ActivityIndicator color={colors.accent} />
              ) : metricsError ? (
                <Text style={styles.helperText}>{metricsError}</Text>
              ) : metrics ? (
                <>
                  {buildMetricEntries(metrics).map((entry) => (
                    <MetricRow
                      key={entry.label}
                      label={entry.label}
                      value={entry.value}
                    />
                  ))}
                  <View style={styles.metricsActions}>
                    <Pressable
                      style={styles.secondaryButton}
                      onPress={() => void loadMetrics()}
                    >
                      <Text style={styles.secondaryButtonText}>Refresh</Text>
                    </Pressable>
                    <Pressable
                      style={styles.primaryButton}
                      onPress={() => {
                        void Share.share({
                          message: formatMetricsExport(metrics),
                          title: "Spent It — 30-Day Habit Metrics",
                        });
                      }}
                    >
                      <Text style={styles.primaryButtonText}>
                        Share / Export Metrics
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Recent Diagnostics Logs</Text>
          <View style={styles.guidePreview}>
            <Text style={styles.guideText}>
              {logs.length === 0
                ? "(No logs yet)"
                : logs
                    .slice(0, 25)
                    .map(
                      (l) =>
                        `${l.timestamp} [${l.level.toUpperCase()}] ${l.message}`
                    )
                    .join("\n")}
            </Text>
          </View>
        </View>

        {statusMessage ? (
          <Text style={styles.statusText}>{statusMessage}</Text>
        ) : null}

        <Pressable style={styles.signOutButton} onPress={onSignOut}>
          <Text style={styles.signOutText}>Sign Out of Monarch</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function AccountToggleRow({
  account,
  enabled,
  onToggle,
}: {
  account: MonarchAccount;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
}) {
  const subtitle = account.subtypeDisplay ?? account.typeDisplay;
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleLabelBlock}>
        <Text style={styles.toggleTitle}>
          {formatAccountDisplayName(account)}
        </Text>
        {subtitle ? <Text style={styles.helperText}>{subtitle}</Text> : null}
      </View>
      <Switch value={enabled} onValueChange={onToggle} />
    </View>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricRow}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function buildMetricEntries(
  metrics: ThirtyDayMetrics
): Array<{ label: string; value: string }> {
  return [
    {
      label: "Current month coverage",
      value:
        metrics.currentMonthCoveragePercent !== null
          ? `${metrics.currentMonthCoveragePercent}% (${metrics.currentMonthNoted}/${metrics.currentMonthEligible})`
          : "—",
    },
    {
      label: "Previous month coverage",
      value:
        metrics.previousMonthCoveragePercent !== null
          ? `${metrics.previousMonthCoveragePercent}% (${metrics.previousMonthNoted}/${metrics.previousMonthEligible})`
          : "—",
    },
    {
      label: "Coverage delta",
      value:
        metrics.coverageDeltaPoints !== null
          ? `${metrics.coverageDeltaPoints >= 0 ? "+" : ""}${metrics.coverageDeltaPoints} pts`
          : "—",
    },
    {
      label: "Notes (weeks 1–2 vs 3–4)",
      value: `${metrics.notesWeeks1To2} → ${metrics.notesWeeks3To4}`,
    },
    {
      label: "Active weeks (last 4)",
      value: `${metrics.activeWeeksOutOf4} of 4`,
    },
    {
      label: "Same-day captures",
      value:
        metrics.sameDayCapturePercent !== null
          ? `${metrics.sameDayCapturePercent}% (${metrics.sameDayCaptureCount}/${metrics.matchedNoteCount})`
          : "—",
    },
    {
      label: "Passes used this month",
      value: String(metrics.passesUsedThisMonth),
    },
  ];
}

function formatMetricsExport(metrics: ThirtyDayMetrics): string {
  return [
    "Spent It — 30-Day Habit Metrics",
    ...buildMetricEntries(metrics).map((e) => `${e.label}: ${e.value}`),
  ].join("\n");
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
  rootHeaderTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  backText: { fontSize: 16, color: colors.accent },
  content: { padding: spacing.lg, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    color: colors.textSecondary,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  valueText: { fontSize: 15, color: colors.textPrimary, fontWeight: "500" },
  helperText: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  toggleLabelBlock: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  inlineFields: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  halfField: {
    flex: 1,
  },
  merchantInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  merchantTextInput: {
    flex: 1,
    marginTop: 0,
  },
  addChipButton: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  addChipButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  chipList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.xs,
  },
  chip: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textPrimary,
  },
  collapsibleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  collapsibleChevron: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.accent,
  },
  otherAccountsToggle: {
    alignSelf: "flex-start",
    paddingTop: spacing.sm,
  },
  metricsBody: {
    marginTop: spacing.sm,
    gap: 6,
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  metricLabel: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  metricsActions: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: radii.sm,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  primaryButtonText: {
    color: colors.accentText,
    fontWeight: "600",
    fontSize: 14,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radii.sm,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  secondaryButtonText: {
    color: colors.accent,
    fontWeight: "600",
    fontSize: 14,
  },
  guidePreview: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  guideText: {
    fontSize: 12,
    color: colors.textPrimary,
    fontFamily: "Menlo",
  },
  statusText: {
    fontSize: 14,
    color: colors.accent,
    textAlign: "center",
  },
  signOutButton: {
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: spacing.xl,
  },
  signOutText: { color: colors.danger, fontWeight: "600", fontSize: 15 },
});
