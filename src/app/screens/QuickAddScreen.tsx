import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { colors, radii, spacing } from "../theme.ts";

export interface QuickAddScreenProps {
  onSaveRawNote: (rawText: string) => Promise<void>;
  onCancel: () => void;
}

export function QuickAddScreen({
  onSaveRawNote,
  onCancel,
}: QuickAddScreenProps) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    setSaving(true);
    try {
      await onSaveRawNote(trimmed);
      onCancel();
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <Pressable onPress={onCancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Quick Add</Text>
        <Pressable
          disabled={saving || !text.trim()}
          onPress={handleSave}
        >
          <Text
            style={[
              styles.saveText,
              (!text.trim() || saving) && styles.saveTextDisabled,
            ]}
          >
            {saving ? "Saving…" : "Save"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text style={styles.hint}>
          Speak (tap the keyboard microphone) or type one sentence about what
          you bought:
        </Text>
        <TextInput
          style={styles.input}
          autoFocus
          multiline
          placeholder='e.g. "Walmart, about $50 on sporting equipment for the kids"'
          placeholderTextColor={colors.textSecondary}
          value={text}
          onChangeText={setText}
        />
      </View>
    </KeyboardAvoidingView>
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
  cancelText: { fontSize: 16, color: colors.textSecondary },
  saveText: { fontSize: 16, fontWeight: "600", color: colors.accent },
  saveTextDisabled: { opacity: 0.4 },
  body: { padding: spacing.lg, gap: spacing.md },
  hint: { fontSize: 14, color: colors.textSecondary },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    minHeight: 140,
    fontSize: 17,
    color: colors.textPrimary,
    textAlignVertical: "top",
  },
});
