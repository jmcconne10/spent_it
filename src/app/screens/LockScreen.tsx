import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing } from "../theme.ts";

export interface LockScreenProps {
  errorMessage: string | null;
  onUnlock: () => void;
}

export function LockScreen({ errorMessage, onUnlock }: LockScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Spent It</Text>
      <Text style={styles.subtitle}>
        Unlock with Face ID, Touch ID, or Passcode to view your purchase notes.
      </Text>
      {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
      <Pressable style={styles.button} onPress={onUnlock}>
        <Text style={styles.buttonText}>Unlock Spent It</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  title: {
    fontSize: 32,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  error: {
    fontSize: 14,
    color: colors.danger,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  button: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  buttonText: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "600",
  },
});
