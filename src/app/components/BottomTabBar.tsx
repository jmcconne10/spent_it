import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing } from "../theme.ts";

export type AppTab = "home" | "transactions" | "settings";

export interface BottomTabBarProps {
  activeTab: AppTab;
  needsAttentionCount: number;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomTabBar({
  activeTab,
  needsAttentionCount,
  onSelectTab,
}: BottomTabBarProps) {
  return (
    <View style={styles.bar}>
      <TabButton
        label="Home"
        active={activeTab === "home"}
        onPress={() => onSelectTab("home")}
        icon={<HomeIcon active={activeTab === "home"} />}
      />
      <TabButton
        label="Transactions"
        active={activeTab === "transactions"}
        badgeCount={needsAttentionCount}
        onPress={() => onSelectTab("transactions")}
        icon={<ListIcon active={activeTab === "transactions"} />}
      />
      <TabButton
        label="Settings"
        active={activeTab === "settings"}
        onPress={() => onSelectTab("settings")}
        icon={<SlidersIcon active={activeTab === "settings"} />}
      />
    </View>
  );
}

function TabButton({
  label,
  active,
  badgeCount = 0,
  icon,
  onPress,
}: {
  label: string;
  active: boolean;
  badgeCount?: number;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.tab}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <View style={styles.iconWrap}>
        {icon}
        {badgeCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {badgeCount > 99 ? "99+" : badgeCount}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

function HomeIcon({ active }: { active: boolean }) {
  const tint = active ? colors.accent : colors.textSecondary;
  return (
    <View style={[styles.ringIconOuter, { borderColor: tint }]}>
      <View style={[styles.ringIconInner, { backgroundColor: tint }]} />
    </View>
  );
}

function ListIcon({ active }: { active: boolean }) {
  const tint = active ? colors.accent : colors.textSecondary;
  return (
    <View style={styles.listIcon}>
      <View style={[styles.listBar, { backgroundColor: tint, width: 18 }]} />
      <View style={[styles.listBar, { backgroundColor: tint, width: 14 }]} />
      <View style={[styles.listBar, { backgroundColor: tint, width: 16 }]} />
    </View>
  );
}

function SlidersIcon({ active }: { active: boolean }) {
  const tint = active ? colors.accent : colors.textSecondary;
  return (
    <View style={styles.slidersIcon}>
      <View style={styles.sliderRow}>
        <View style={[styles.sliderTrack, { backgroundColor: tint }]} />
        <View style={[styles.sliderKnob, { borderColor: tint, left: 4 }]} />
      </View>
      <View style={styles.sliderRow}>
        <View style={[styles.sliderTrack, { backgroundColor: tint }]} />
        <View style={[styles.sliderKnob, { borderColor: tint, left: 10 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: spacing.sm,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 2,
  },
  iconWrap: {
    height: 22,
    minWidth: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  labelActive: {
    color: colors.accent,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: radii.pill,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  ringIconOuter: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2.2,
    alignItems: "center",
    justifyContent: "center",
  },
  ringIconInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  listIcon: {
    width: 18,
    height: 15,
    justifyContent: "space-between",
  },
  listBar: {
    height: 2.2,
    borderRadius: 2,
  },
  slidersIcon: {
    width: 18,
    height: 15,
    justifyContent: "space-around",
  },
  sliderRow: {
    width: 18,
    height: 7,
    justifyContent: "center",
  },
  sliderTrack: {
    height: 2,
    borderRadius: 1,
    width: 18,
  },
  sliderKnob: {
    position: "absolute",
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.8,
    backgroundColor: colors.surface,
  },
});
