import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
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
  onSaveTagOverride: (next: string | null) => Promise<void>;
  onImportBaseGuide: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBack: () => void;
}

export function SettingsScreen({
  userEmail,
  defaultTagName,
  tagOverride,
  activeEngine,
  baseCategoryGuide,
  logs,
  onSaveTagOverride,
  onImportBaseGuide,
  onSignOut,
  onBack,
}: SettingsScreenProps) {
  const [tagInput, setTagInput] = useState(tagOverride ?? "");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 48 }} />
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
  helperText: { fontSize: 13, color: colors.textSecondary },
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
