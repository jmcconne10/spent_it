import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing } from "../theme.ts";

export interface SetupGuideScreenProps {
  onBack: () => void;
}

export function SetupGuideScreen({ onBack }: SetupGuideScreenProps) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onBack}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Siri &amp; Lock Screen Setup</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>1. Hands-Free Siri Capture</Text>
          <Text style={styles.body}>
            Spent It registers ready-to-use Siri shortcuts automatically—no
            Shortcuts setup needed. Just say:
          </Text>
          <View style={styles.quoteBox}>
            <Text style={styles.quoteText}>
              • &quot;Hey Siri, log a purchase in Spent It&quot;
            </Text>
            <Text style={styles.quoteText}>
              • &quot;Hey Siri, log it in Spent It&quot;
            </Text>
            <Text style={styles.quoteText}>
              • &quot;Hey Siri, record a purchase in Spent It&quot;
            </Text>
          </View>
          <Text style={styles.hint}>
            Siri will ask &quot;What did you buy?&quot; and save your note
            instantly without opening the app or unlocking your phone.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            2. Lock Screen &quot;Log a Purchase&quot; Button
          </Text>
          <Text style={styles.body}>
            Add a one-tap button right on your Lock Screen:
          </Text>
          <Text style={styles.step}>
            1. Touch and hold your iPhone Lock Screen, tap{" "}
            <Text style={styles.bold}>Customize</Text>, then tap{" "}
            <Text style={styles.bold}>Lock Screen</Text>.
          </Text>
          <Text style={styles.step}>
            2. Tap the <Text style={styles.bold}>widget row under the clock</Text>{" "}
            (or tap <Text style={styles.bold}>–</Text> on one of the two bottom
            corners and tap <Text style={styles.bold}>+</Text>).
          </Text>
          <Text style={styles.step}>
            3. Search for <Text style={styles.bold}>Shortcuts</Text> and add the{" "}
            <Text style={styles.bold}>Shortcut</Text> widget/control.
          </Text>
          <Text style={styles.step}>
            4. While still in Customize mode, tap the newly added Shortcut tile,
            search for <Text style={styles.bold}>Spent It</Text>, and pick{" "}
            <Text style={styles.bold}>Log a Purchase</Text>.
          </Text>
          <Text style={styles.step}>
            5. Tap <Text style={styles.bold}>Done</Text>.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>3. Clear Month Widgets</Text>
          <Text style={styles.body}>
            Track your monthly progress right on your Lock Screen or Home Screen:
          </Text>
          <Text style={styles.step}>
            • <Text style={styles.bold}>Lock Screen:</Text> Customize Lock Screen
            → tap the widget row under the clock → pick{" "}
            <Text style={styles.bold}>Spent It</Text> → add the circular Clear
            Month ring.
          </Text>
          <Text style={styles.step}>
            • <Text style={styles.bold}>Home Screen:</Text> Long-press an empty
            area → tap <Text style={styles.bold}>Edit → Add Widget</Text> →
            search <Text style={styles.bold}>Spent It</Text> → choose Small or
            Medium.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>4. Speaking Splits &amp; Categories</Text>
          <Text style={styles.body}>
            Try phrasing notes naturally—Spent It understands rough splits and
            explicit category overrides:
          </Text>
          <View style={styles.quoteBox}>
            <Text style={styles.quoteText}>
              • &quot;Spent about $100 at Walmart, $40 to clothing and the rest
              to grocery&quot;
            </Text>
            <Text style={styles.quoteText}>
              • &quot;Split $80 at Target half groceries, half household&quot;
            </Text>
            <Text style={styles.quoteText}>
              • &quot;Put in miscellaneous, $22 at Chipotle for work travel&quot;
            </Text>
          </View>
        </View>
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
  backText: { fontSize: 16, color: colors.accent, fontWeight: "600" },
  headerTitle: { fontSize: 17, fontWeight: "700", color: colors.textPrimary },
  headerSpacer: { width: 48 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  step: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  bold: {
    fontWeight: "700",
  },
  quoteBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    padding: spacing.sm,
    gap: 6,
  },
  quoteText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
});
