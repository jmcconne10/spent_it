import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationBanner,
  NotedWeeksState,
} from "../../motivation/types.ts";
import { formatShortIsoDate } from "../formatDate.ts";
import { colors, radii, spacing } from "../theme.ts";

export interface ClearMonthCardProps {
  clearMonth: ClearMonthSummary | null;
  weeksState: NotedWeeksState;
  showWeeklyRun: boolean;
  banners: MotivationBanner[];
  recap: MonthRecap | null;
  todayIsoDate: string;
  onDismissBanner: (id: string) => void;
  onDismissRecap: (monthKey: string) => void;
}

const EMERALD = "#15803D";
const EMERALD_BG = "#ECFDF5";
const EMERALD_BORDER = "#A7F3D0";

export function ClearMonthCard({
  clearMonth,
  weeksState,
  showWeeklyRun,
  banners,
  recap,
  todayIsoDate,
  onDismissBanner,
  onDismissRecap,
}: ClearMonthCardProps) {
  const progress = computeRingProgress(clearMonth);
  const isStale =
    clearMonth !== null && clearMonth.asOfIso.slice(0, 10) < todayIsoDate;

  const monthTitle = clearMonth
    ? clearMonth.isRingClosed
      ? `${clearMonth.monthLabel} is clear.`
      : `${clearMonth.monthLabel}`
    : "Clear Month";

  const ringSubtitle = !clearMonth
    ? "Pull down to sync Monarch"
    : clearMonth.hidePercent
      ? `${clearMonth.notedCount} of ${clearMonth.eligibleCount} noted`
      : clearMonth.isRingClosed
        ? `${clearMonth.notedCount} of ${clearMonth.eligibleCount} purchases explained`
        : `${clearMonth.notedCount} of ${clearMonth.eligibleCount} noted · ${clearMonth.targetPercent}% goal`;

  const runUnit = weeksState.currentRun === 1 ? "week" : "weeks";

  return (
    <View style={styles.wrapper}>
      {recap ? (
        <View style={styles.recapCard}>
          <Text style={styles.recapTitle}>Monthly Recap</Text>
          <Text style={styles.recapBody}>{recap.message}</Text>
          <Pressable
            style={styles.recapButton}
            onPress={() => onDismissRecap(recap.monthKey)}
          >
            <Text style={styles.recapButtonText}>Got it</Text>
          </Pressable>
        </View>
      ) : null}

      <View
        style={[
          styles.card,
          clearMonth?.isRingClosed && styles.cardClosed,
        ]}
      >
        <View style={styles.mainRow}>
          <ProgressRing
            progress={progress}
            label={
              !clearMonth
                ? "—"
                : clearMonth.hidePercent
                  ? `${clearMonth.notedCount}/${clearMonth.eligibleCount}`
                  : `${clearMonth.percent}%`
            }
            closed={clearMonth?.isRingClosed ?? false}
          />

          <View style={styles.details}>
            <Text style={styles.monthTitle}>{monthTitle}</Text>
            <Text style={styles.ringSubtitle}>{ringSubtitle}</Text>

            {showWeeklyRun ? (
              <View style={styles.runRow}>
                <Text style={styles.runText}>
                  {weeksState.currentRun > 0
                    ? `${weeksState.currentRun} ${runUnit} running`
                    : "Ready for week 1"}
                </Text>
                <View style={styles.pillRow}>
                  <View style={styles.metaPill}>
                    <Text style={styles.metaPillText}>
                      {weeksState.passAvailableThisMonth
                        ? "1 pass ready"
                        : "Pass used"}
                    </Text>
                  </View>
                  {weeksState.bestRun > 0 ? (
                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>
                        Best: {weeksState.bestRun}w
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}

            {clearMonth && clearMonth.mysteryChargesSolved > 0 ? (
              <Text style={styles.mysteryText}>
                {clearMonth.mysteryChargesSolved}{" "}
                {clearMonth.mysteryChargesSolved === 1
                  ? "mystery charge"
                  : "mystery charges"}{" "}
                solved this month
              </Text>
            ) : null}

            {isStale && clearMonth ? (
              <Text style={styles.asOfText}>
                as of {formatShortIsoDate(clearMonth.asOfIso)}
              </Text>
            ) : null}
          </View>
        </View>

        {banners.map((banner) => (
          <View key={banner.id} style={styles.noticeRow}>
            <Text style={styles.noticeText}>{banner.message}</Text>
            <Pressable
              hitSlop={8}
              onPress={() => onDismissBanner(banner.id)}
            >
              <Text style={styles.dismissText}>✕</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

function ProgressRing({
  progress,
  label,
  closed,
}: {
  progress: number;
  label: string;
  closed: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const deg = Math.round(clamped * 360);
  const rightDeg = Math.min(180, deg);
  const leftDeg = Math.max(0, deg - 180);

  return (
    <View style={styles.ringOuter}>
      <View style={styles.ringTrack} />
      <View style={styles.halfRightClip}>
        <View
          style={[
            styles.halfCircleRight,
            { transform: [{ rotate: `${rightDeg - 135}deg` }] },
          ]}
        />
      </View>
      {leftDeg > 0 ? (
        <View style={styles.halfLeftClip}>
          <View
            style={[
              styles.halfCircleLeft,
              { transform: [{ rotate: `${leftDeg - 135}deg` }] },
            ]}
          />
        </View>
      ) : null}
      <View style={[styles.ringInner, closed && styles.ringInnerClosed]}>
        <Text style={[styles.ringLabel, closed && styles.ringLabelClosed]}>
          {label}
        </Text>
      </View>
    </View>
  );
}

function computeRingProgress(summary: ClearMonthSummary | null): number {
  if (!summary || summary.eligibleCount === 0) {
    return 0;
  }
  if (summary.hidePercent) {
    return Math.min(1, summary.notedCount / summary.eligibleCount);
  }
  if (summary.targetPercent <= 0) {
    return 0;
  }
  return Math.min(1, summary.percent / summary.targetPercent);
}

const RING_SIZE = 68;
const RING_THICKNESS = 7;

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.sm,
  },
  recapCard: {
    backgroundColor: EMERALD_BG,
    borderColor: EMERALD_BORDER,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 6,
  },
  recapTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: EMERALD,
  },
  recapBody: {
    fontSize: 14,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  recapButton: {
    alignSelf: "flex-start",
    backgroundColor: EMERALD,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    marginTop: 2,
  },
  recapButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardClosed: {
    borderColor: EMERALD_BORDER,
    backgroundColor: EMERALD_BG,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  details: {
    flex: 1,
    gap: 3,
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  ringSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  runRow: {
    marginTop: 4,
    gap: 4,
  },
  runText: {
    fontSize: 14,
    fontWeight: "600",
    color: EMERALD,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  metaPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  mysteryText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  asOfText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    backgroundColor: EMERALD_BG,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: EMERALD_BORDER,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
  },
  dismissText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textSecondary,
    paddingHorizontal: 4,
  },
  ringOuter: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ringTrack: {
    position: "absolute",
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_THICKNESS,
    borderColor: "#D1FAE5",
  },
  halfRightClip: {
    position: "absolute",
    right: 0,
    width: RING_SIZE / 2,
    height: RING_SIZE,
    overflow: "hidden",
  },
  halfLeftClip: {
    position: "absolute",
    left: 0,
    width: RING_SIZE / 2,
    height: RING_SIZE,
    overflow: "hidden",
  },
  halfCircleRight: {
    position: "absolute",
    left: -RING_SIZE / 2,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_THICKNESS,
    borderColor: "transparent",
    borderTopColor: EMERALD,
    borderRightColor: EMERALD,
  },
  halfCircleLeft: {
    position: "absolute",
    left: 0,
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_THICKNESS,
    borderColor: "transparent",
    borderBottomColor: EMERALD,
    borderLeftColor: EMERALD,
  },
  ringInner: {
    width: RING_SIZE - RING_THICKNESS * 2,
    height: RING_SIZE - RING_THICKNESS * 2,
    borderRadius: (RING_SIZE - RING_THICKNESS * 2) / 2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  ringInnerClosed: {
    backgroundColor: EMERALD_BG,
  },
  ringLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  ringLabelClosed: {
    color: EMERALD,
  },
});
