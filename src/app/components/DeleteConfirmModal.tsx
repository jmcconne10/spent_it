import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { PurchaseNote } from "../../storage/types.ts";
import { resolveDeleteConfirmationMessage } from "../deletePreference.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface DeleteConfirmModalProps {
  note: PurchaseNote | null;
  deleting: boolean;
  onConfirm: (keepShowingConfirmation: boolean) => void;
  onCancel: () => void;
}

export function DeleteConfirmModal({
  note,
  deleting,
  onConfirm,
  onCancel,
}: DeleteConfirmModalProps) {
  if (!note) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!deleting) {
          onCancel();
        }
      }}
    >
      <DeleteConfirmDialog
        key={note.id}
        note={note}
        deleting={deleting}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    </Modal>
  );
}

function DeleteConfirmDialog({
  note,
  deleting,
  onConfirm,
  onCancel,
}: {
  note: PurchaseNote;
  deleting: boolean;
  onConfirm: (keepShowingConfirmation: boolean) => void;
  onCancel: () => void;
}) {
  const [keepShowing, setKeepShowing] = useState(true);
  const { title, body } = resolveDeleteConfirmationMessage(note);

  return (
    <View style={styles.backdrop}>
      <View style={styles.dialog}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>

        <Pressable
          style={styles.checkboxRow}
          disabled={deleting}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: keepShowing }}
          onPress={() => setKeepShowing((prev) => !prev)}
        >
          <View
            style={[styles.checkbox, keepShowing && styles.checkboxChecked]}
          >
            {keepShowing ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.checkboxLabel}>Show delete confirmation</Text>
        </Pressable>

        <View style={styles.actions}>
          <Pressable
            style={styles.cancelButton}
            disabled={deleting}
            onPress={onCancel}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={styles.deleteButton}
            disabled={deleting}
            onPress={() => onConfirm(keepShowing)}
          >
            {deleting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.deleteText}>Delete</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  dialog: {
    width: "100%",
    maxWidth: 330,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: "center",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.8,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkmark: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 15,
  },
  checkboxLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.textPrimary,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: 2,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    paddingVertical: 11,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  deleteButton: {
    flex: 1,
    backgroundColor: colors.danger,
    borderRadius: radii.sm,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
