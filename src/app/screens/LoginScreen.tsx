import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { resolveMfaCode } from "../../monarch/totp.ts";
import type { MonarchClient } from "../../monarch/types.ts";
import { INDEPENDENT_APP_DISCLAIMER } from "../legalLinks.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface LoginScreenProps {
  monarch: MonarchClient;
  onAuthenticated: (token: string) => Promise<void>;
  onStartDemo?: () => void;
  onBack?: () => void;
}

export function LoginScreen({
  monarch,
  onAuthenticated,
  onStartDemo,
  onBack,
}: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaMethod, setMfaMethod] = useState<"totp" | "email_otp" | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      const resolvedTotp =
        mfaMethod === "totp" ? resolveMfaCode(mfaCode) : undefined;
      const result = await monarch.login({
        email: email.trim(),
        password,
        ...(mfaMethod === "totp" ? { mfaCode: resolvedTotp } : {}),
        ...(mfaMethod === "email_otp" ? { emailOtp: mfaCode.trim() } : {}),
      });

      if (result.status === "mfa_required") {
        setMfaMethod(result.method);
        setMfaCode("");
        return;
      }

      await onAuthenticated(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.title}>Sign in to Monarch</Text>
        <Text style={styles.subtitle}>
          Sign in with your Monarch Money account. Only your session token is
          stored in the iOS Keychain—your password is never saved.
        </Text>

        {!mfaMethod ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Monarch email"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              value={email}
              onChangeText={setEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry
              textContentType="password"
              value={password}
              onChangeText={setPassword}
            />
          </>
        ) : (
          <>
            <Text style={styles.mfaHelp}>
              {mfaMethod === "email_otp"
                ? "Monarch emailed a verification code. Enter the 6-digit code below."
                : "Enter a 6-digit code from your authenticator app (or email/text), OR paste your Monarch Base32 TOTP setup key (used once and not stored)."}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="6-digit code or Base32 TOTP key"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
              textContentType="oneTimeCode"
              value={mfaCode}
              onChangeText={setMfaCode}
            />
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={[styles.button, submitting && styles.buttonDisabled]}
          disabled={submitting}
          onPress={handleSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={colors.accentText} />
          ) : (
            <Text style={styles.buttonText}>
              {mfaMethod ? "Verify & Sign In" : "Continue"}
            </Text>
          )}
        </Pressable>

        {mfaMethod ? (
          <Pressable
            style={styles.backLink}
            onPress={() => {
              setMfaMethod(null);
              setMfaCode("");
              setError(null);
            }}
          >
            <Text style={styles.backLinkText}>Back to email &amp; password</Text>
          </Pressable>
        ) : (
          <View style={styles.secondaryLinks}>
            {onStartDemo ? (
              <Pressable style={styles.demoButton} onPress={onStartDemo}>
                <Text style={styles.demoButtonText}>
                  Try Demo Mode (No Account Needed)
                </Text>
              </Pressable>
            ) : null}
            {onBack ? (
              <Pressable style={styles.backLink} onPress={onBack}>
                <Text style={styles.backLinkText}>← Back to Welcome</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <Text style={styles.disclaimer}>{INDEPENDENT_APP_DISCLAIMER}</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
  },
  mfaHelp: {
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    marginBottom: spacing.md,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
    marginBottom: spacing.md,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radii.sm,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "600",
  },
  backLink: {
    marginTop: spacing.md,
    alignItems: "center",
  },
  backLinkText: {
    color: colors.accent,
    fontSize: 14,
  },
  secondaryLinks: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  demoButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 11,
    alignItems: "center",
    backgroundColor: colors.background,
  },
  demoButtonText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  disclaimer: {
    marginTop: spacing.md,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
    textAlign: "center",
  },
});
