import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { DEFAULT_BASE_CATEGORY_GUIDE } from "../../assets/defaultCategoryGuide.ts";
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
import {
  GEMINI_API_KEY_URL,
  INDEPENDENT_APP_DISCLAIMER,
  PRIVACY_POLICY_URL,
  SUPPORT_URL,
} from "../legalLinks.ts";
import { colors, radii, spacing } from "../theme.ts";
import { APP_VERSION_LABEL } from "../version.ts";

export interface SettingsScreenProps {
  demoMode?: boolean;
  userEmail: string | null;
  defaultTagName: string | null;
  tagOverride: string | null;
  activeEngine: ParserEngine;
  hasGeminiApiKey: boolean;
  requireAppLock: boolean;
  baseCategoryGuide: string;
  logs: LogEntry[];
  motivationSettings: MotivationSettings;
  confirmBeforeDelete: boolean;
  accounts: MonarchAccount[];
  excludedAccountIds: string[];
  onSaveGeminiApiKey: (apiKey: string | null) => Promise<void>;
  onSaveRequireAppLock: (next: boolean) => Promise<void>;
  onSaveConfirmBeforeDelete: (next: boolean) => Promise<void>;
  onToggleExcludedAccount: (
    accountId: string,
    enabled: boolean
  ) => Promise<void>;
  onSaveMotivationSettings: (next: MotivationSettings) => Promise<void>;
  onLoadThirtyDayMetrics: () => Promise<ThirtyDayMetrics>;
  onSaveTagOverride: (next: string | null) => Promise<void>;
  onSaveBaseGuide: (markdown: string) => Promise<void>;
  onResetBaseGuide: () => Promise<void>;
  onImportBaseGuide: () => Promise<void>;
  onOpenSetupGuide: () => void;
  onSignOut: () => Promise<void>;
}

export function SettingsScreen({
  demoMode = false,
  userEmail,
  defaultTagName,
  tagOverride,
  activeEngine,
  hasGeminiApiKey,
  requireAppLock,
  baseCategoryGuide,
  logs,
  motivationSettings,
  confirmBeforeDelete,
  accounts,
  excludedAccountIds,
  onSaveGeminiApiKey,
  onSaveRequireAppLock,
  onSaveConfirmBeforeDelete,
  onToggleExcludedAccount,
  onSaveMotivationSettings,
  onLoadThirtyDayMetrics,
  onSaveTagOverride,
  onSaveBaseGuide,
  onResetBaseGuide,
  onImportBaseGuide,
  onOpenSetupGuide,
  onSignOut,
}: SettingsScreenProps) {
  const [tagInput, setTagInput] = useState(tagOverride ?? "");
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [guideDraft, setGuideDraft] = useState(baseCategoryGuide);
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
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [showOtherAccounts, setShowOtherAccounts] = useState(false);
  const [savedFlash, setSavedFlash] = useState<
    "gemini" | "goals" | "tag" | "guide" | null
  >(null);
  const savedFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashSaved = (key: "gemini" | "goals" | "tag" | "guide") => {
    setSavedFlash(key);
    if (savedFlashTimerRef.current) {
      clearTimeout(savedFlashTimerRef.current);
    }
    savedFlashTimerRef.current = setTimeout(() => {
      setSavedFlash(null);
      savedFlashTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (savedFlashTimerRef.current) {
        clearTimeout(savedFlashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setGuideDraft(baseCategoryGuide);
  }, [baseCategoryGuide]);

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
    flashSaved("goals");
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
          <Text style={styles.valueText}>
            {demoMode ? "Demo Mode (Offline Sample)" : (userEmail ?? "Signed in")}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Siri, Lock Screen &amp; Widgets</Text>
          <Text style={styles.helperText}>
            Log purchases hands-free with Siri or a one-tap Lock Screen
            shortcut.
          </Text>
          <Pressable
            style={styles.secondaryButton}
            onPress={onOpenSetupGuide}
          >
            <Text style={styles.secondaryButtonText}>
              Open Setup Guide →
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>AI Parsing</Text>
          <Text style={styles.subLabel}>Active Engine</Text>
          <Text style={styles.valueText}>
            {demoMode
              ? "Demo Mode (Offline Local Parser)"
              : activeEngine === "apple"
                ? "Apple Intelligence (On-Device)"
                : activeEngine === "gemini"
                  ? "Gemini (Your API Key)"
                  : "Manual (No AI parser configured)"}
          </Text>
          <Text style={styles.helperText}>
            Apple Intelligence runs free on-device on supported iPhones (iOS
            26+). On other devices—or as a backup parser—you can add your own
            free Google AI Studio Gemini API key (stored in iOS Keychain).
          </Text>
          <Text style={styles.subLabel}>
            Gemini API Key ({hasGeminiApiKey ? "Saved in Keychain" : "Not set"})
          </Text>
          <TextInput
            style={styles.input}
            value={geminiKeyInput}
            onChangeText={setGeminiKeyInput}
            placeholder={
              hasGeminiApiKey
                ? "•••••••••••••••• (paste new key to replace)"
                : "Paste Gemini API key (optional)"
            }
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          <View style={styles.buttonRow}>
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                styles.flexButton,
                savedFlash === "gemini" && styles.savedButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={async () => {
                const trimmed = geminiKeyInput.trim();
                if (!trimmed) {
                  setStatusMessage("Paste a Gemini API key first.");
                  return;
                }
                try {
                  await onSaveGeminiApiKey(trimmed);
                  setGeminiKeyInput("");
                  setStatusMessage("Gemini API key saved to Keychain.");
                  flashSaved("gemini");
                } catch (err) {
                  setStatusMessage(
                    err instanceof Error
                      ? err.message
                      : "Could not save Gemini API key."
                  );
                }
              }}
            >
              <Text style={styles.primaryButtonText}>
                {savedFlash === "gemini" ? "✓ Saved" : "Save Key"}
              </Text>
            </Pressable>
            {hasGeminiApiKey ? (
              <Pressable
                style={[styles.secondaryButton, styles.flexButton]}
                onPress={async () => {
                  try {
                    await onSaveGeminiApiKey(null);
                    setGeminiKeyInput("");
                    setStatusMessage("Gemini API key removed.");
                  } catch (err) {
                    setStatusMessage(
                      err instanceof Error
                        ? err.message
                        : "Could not remove Gemini API key."
                    );
                  }
                }}
              >
                <Text style={styles.secondaryButtonText}>Remove Key</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            style={styles.linkButton}
            onPress={() => void Linking.openURL(GEMINI_API_KEY_URL)}
          >
            <Text style={styles.linkButtonText}>
              Get a free Gemini API key at Google AI Studio ↗
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Matching Accounts (This Phone)</Text>
          <Text style={styles.helperText}>
            Only checked accounts can auto-match notes from this phone. Turn off
            separate personal cards belonging to another household member while
            keeping your own and shared cards checked. Does not affect the Clear
            Month ring.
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
              <Text style={styles.toggleTitle}>Require App Lock</Text>
              <Text style={styles.helperText}>
                Ask for Face ID, Touch ID, or Passcode when opening Spent It.
              </Text>
            </View>
            <Switch
              value={requireAppLock}
              onValueChange={async (val) => {
                try {
                  await onSaveRequireAppLock(val);
                  setStatusMessage(
                    val ? "App Lock turned on." : "App Lock turned off."
                  );
                } catch (err) {
                  setStatusMessage(
                    err instanceof Error
                      ? err.message
                      : "Could not save App Lock preference."
                  );
                }
              }}
            />
          </View>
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
          <Text style={styles.sectionLabel}>Clear Month &amp; Noted Weeks</Text>
          <Text style={styles.helperText}>
            The ring counts eligible card purchases noted in your Monarch
            account. Bills, subscriptions and transfers never count. Your weekly
            run counts only notes logged on this phone.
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
            style={({ pressed }) => [
              styles.secondaryButton,
              savedFlash === "goals" && styles.savedButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => void handleSaveThresholds()}
          >
            <Text
              style={[
                styles.secondaryButtonText,
                savedFlash === "goals" && styles.primaryButtonText,
              ]}
            >
              {savedFlash === "goals" ? "✓ Saved" : "Save Ring Goals"}
            </Text>
          </Pressable>

          <Text style={styles.subLabel}>Excluded merchants (never count)</Text>
          <View style={styles.merchantInputRow}>
            <TextInput
              style={[styles.input, styles.merchantTextInput]}
              value={merchantInput}
              onChangeText={setMerchantInput}
              placeholder="e.g. Electric Co, Car Insurance"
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
            {defaultTagName ?? "e.g. Alex's note"}). Leave blank to use the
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
            style={({ pressed }) => [
              styles.primaryButton,
              savedFlash === "tag" && styles.savedButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={async () => {
              await onSaveTagOverride(tagInput.trim() || null);
              setStatusMessage("Tag preference saved.");
              flashSaved("tag");
            }}
          >
            <Text style={styles.primaryButtonText}>
              {savedFlash === "tag" ? "✓ Saved" : "Save Tag Preference"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Base Category Guide</Text>
          <Text style={styles.helperText}>
            Plain-text or Markdown hints sent to the parser alongside your real
            Monarch categories. Edit directly below or import a .md file.
          </Text>
          <TextInput
            style={[styles.input, styles.guideEditorInput]}
            value={guideDraft}
            onChangeText={setGuideDraft}
            multiline
            textAlignVertical="top"
            placeholder="Describe your budget category rules..."
            placeholderTextColor={colors.textSecondary}
          />
          <View style={styles.buttonRow}>
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                styles.flexButton,
                savedFlash === "guide" && styles.savedButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={async () => {
                setStatusMessage(null);
                try {
                  await onSaveBaseGuide(guideDraft);
                  setStatusMessage("Base category guide saved.");
                  flashSaved("guide");
                } catch (err) {
                  setStatusMessage(
                    err instanceof Error ? err.message : "Could not save guide."
                  );
                }
              }}
            >
              <Text style={styles.primaryButtonText}>
                {savedFlash === "guide" ? "✓ Saved" : "Save Guide"}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryButton, styles.flexButton]}
              onPress={() => {
                Alert.alert(
                  "Reset Category Guide",
                  "Restore the bundled starter category guide?",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Reset",
                      style: "destructive",
                      onPress: () => {
                        void onResetBaseGuide()
                          .then(() => {
                            setGuideDraft(DEFAULT_BASE_CATEGORY_GUIDE);
                            setStatusMessage("Reset to starter category guide.");
                          })
                          .catch((err) =>
                            setStatusMessage(
                              err instanceof Error
                                ? err.message
                                : "Reset failed."
                            )
                          );
                      },
                    },
                  ]
                );
              }}
            >
              <Text style={styles.secondaryButtonText}>Reset Default</Text>
            </Pressable>
          </View>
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
              Import from File (.md)
            </Text>
          </Pressable>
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
          <Text style={styles.sectionLabel}>About &amp; Legal</Text>
          <Text style={styles.helperText}>{INDEPENDENT_APP_DISCLAIMER}</Text>
          <View style={styles.legalLinksRow}>
            <Pressable
              style={styles.linkButton}
              onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
            >
              <Text style={styles.linkButtonText}>Privacy Policy ↗</Text>
            </Pressable>
            <Pressable
              style={styles.linkButton}
              onPress={() => void Linking.openURL(SUPPORT_URL)}
            >
              <Text style={styles.linkButtonText}>Support ↗</Text>
            </Pressable>
          </View>
          <Text style={styles.versionFoot}>Spent It {APP_VERSION_LABEL}</Text>
        </View>

        <View style={styles.card}>
          <Pressable
            style={styles.collapsibleHeader}
            onPress={() => setLogsExpanded((prev) => !prev)}
          >
            <Text style={styles.sectionLabel}>Troubleshooting &amp; Logs</Text>
            <Text style={styles.collapsibleChevron}>
              {logsExpanded ? "Hide" : "Show"}
            </Text>
          </Pressable>
          {logsExpanded ? (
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
          ) : null}
        </View>

        {statusMessage ? (
          <Text style={styles.statusText}>{statusMessage}</Text>
        ) : null}

        <Pressable style={styles.signOutButton} onPress={onSignOut}>
          <Text style={styles.signOutText}>
            {demoMode ? "Exit Demo Mode" : "Sign Out of Monarch"}
          </Text>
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
  savedButton: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  buttonPressed: {
    opacity: 0.72,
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
  guideEditorInput: {
    minHeight: 160,
    fontSize: 13,
    fontFamily: "Menlo",
  },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flexButton: {
    flex: 1,
  },
  linkButton: {
    paddingVertical: 6,
  },
  linkButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "600",
  },
  legalLinksRow: {
    flexDirection: "row",
    gap: spacing.lg,
    marginTop: spacing.xs,
  },
  versionFoot: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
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
