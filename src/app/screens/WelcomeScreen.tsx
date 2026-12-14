import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { INDEPENDENT_APP_DISCLAIMER } from "../legalLinks.ts";
import { colors, radii, spacing } from "../theme.ts";
import { APP_VERSION_LABEL } from "../version.ts";

export interface WelcomeScreenProps {
  onSignIn: () => void;
  onStartDemo: () => void;
  startingDemo?: boolean;
}

export function WelcomeScreen({
  onSignIn,
  onStartDemo,
  startingDemo = false,
}: WelcomeScreenProps) {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.appTitle}>Spent It</Text>
        <Text style={styles.tagline}>
          3-second voice &amp; text purchase notes that automatically match and
          split in Monarch Money.
        </Text>
      </View>

      <View style={styles.card}>
        <FeatureRow
          step="1"
          title="Capture right at checkout"
          body='Use Siri ("Hey Siri, log a purchase in Spent It"), a Lock Screen shortcut, or Quick Add before you forget what you bought.'
        />
        <FeatureRow
          step="2"
          title="Smart parsing & splits"
          body='On-device Apple Intelligence (or your own free Gemini API key) maps notes—and rough splits like "$40 clothing, rest groceries"—to your real Monarch categories.'
        />
        <FeatureRow
          step="3"
          title="Auto-match with guardrails"
          body="Matches charges automatically, lets you filter which cards match on this phone, flags ties for review, and reverts cleanly if you unlink or delete."
        />
      </View>

      <View style={styles.actions}>
        <Pressable
          style={[styles.primaryButton, startingDemo && styles.disabled]}
          disabled={startingDemo}
          onPress={onSignIn}
        >
          <Text style={styles.primaryButtonText}>Sign in to Monarch Money</Text>
        </Pressable>

        <Pressable
          style={[styles.secondaryButton, startingDemo && styles.disabled]}
          disabled={startingDemo}
          onPress={onStartDemo}
        >
          <Text style={styles.secondaryButtonText}>
            {startingDemo ? "Loading Demo…" : "Try Demo Mode (Offline)"}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.disclaimer}>{INDEPENDENT_APP_DISCLAIMER}</Text>
      <Text style={styles.version}>{APP_VERSION_LABEL}</Text>
    </ScrollView>
  );
}

function FeatureRow({
  step,
  title,
  body,
}: {
  step: string;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.featureRow}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepBadgeText}>{step}</Text>
      </View>
      <View style={styles.featureText}>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: "center",
    backgroundColor: colors.background,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  hero: {
    gap: spacing.xs,
  },
  appTitle: {
    fontSize: 34,
    fontWeight: "800",
    color: colors.textPrimary,
  },
  tagline: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  stepBadgeText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: "700",
  },
  featureText: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  featureBody: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  actions: {
    gap: spacing.sm,
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    paddingVertical: 15,
    alignItems: "center",
  },
  primaryButtonText: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.6,
  },
  disclaimer: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
    color: colors.textSecondary,
  },
  version: {
    fontSize: 11,
    textAlign: "center",
    color: colors.textSecondary,
  },
});
