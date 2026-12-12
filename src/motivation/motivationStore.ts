import { formatShortIsoDate } from "../app/formatDate.ts";
import type { MonarchClient } from "../monarch/types.ts";
import type {
  NoteRepository,
  PurchaseNote,
  SqlExecutor,
} from "../storage/types.ts";
import {
  buildMonthRecap,
  computeClearMonth,
  DEFAULT_MOTIVATION_SETTINGS,
  formatMonthName,
  getMonthDateBounds,
  getPreviousMonthKey,
} from "./clearMonth.ts";
import { getLocalIsoDate, toLocalDateKey } from "./dateUtils.ts";
import { computeNotedWeeks } from "./notedWeeks.ts";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationSettings,
  NotedWeeksState,
  WidgetSnapshot,
} from "./types.ts";

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS motivation_state (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );
`;

const KEY_SETTINGS = "settings";
const KEY_DISMISSED_BANNERS = "dismissed_banners";
const KEY_LAST_DISMISSED_RECAP_MONTH = "last_dismissed_recap_month";
const KEY_CACHED_CLEAR_MONTH = "cached_clear_month";
const KEY_CACHED_RECAP = "cached_recap";

export interface MotivationStore {
  init(): Promise<void>;
  getSettings(): Promise<MotivationSettings>;
  saveSettings(settings: MotivationSettings): Promise<void>;
  getDismissedBannerIds(): Promise<string[]>;
  dismissBanner(id: string): Promise<void>;
  getLastDismissedRecapMonth(): Promise<string | null>;
  dismissRecapMonth(monthKey: string): Promise<void>;
  getCachedClearMonth(): Promise<ClearMonthSummary | null>;
  saveCachedClearMonth(summary: ClearMonthSummary): Promise<void>;
  getCachedRecap(): Promise<MonthRecap | null>;
  saveCachedRecap(recap: MonthRecap | null): Promise<void>;
}

export function createMotivationStore(sql: SqlExecutor): MotivationStore {
  let bannerWriteQueue: Promise<void> = Promise.resolve();

  async function getJson<T>(key: string): Promise<T | null> {
    const row = await sql.get<{ value_json: string }>(
      "SELECT value_json FROM motivation_state WHERE key = ?",
      [key]
    );
    if (!row) {
      return null;
    }
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return null;
    }
  }

  async function setJson(key: string, value: unknown): Promise<void> {
    await sql.run(
      "INSERT OR REPLACE INTO motivation_state (key, value_json) VALUES (?, ?)",
      [key, JSON.stringify(value)]
    );
  }

  return {
    async init(): Promise<void> {
      await sql.exec(SCHEMA_SQL);
    },

    async getSettings(): Promise<MotivationSettings> {
      const saved = await getJson<Partial<MotivationSettings>>(KEY_SETTINGS);
      if (!saved) {
        return { ...DEFAULT_MOTIVATION_SETTINGS };
      }
      return {
        showWeeklyRun:
          typeof saved.showWeeklyRun === "boolean"
            ? saved.showWeeklyRun
            : DEFAULT_MOTIVATION_SETTINGS.showWeeklyRun,
        showCaptureConfirmation:
          typeof saved.showCaptureConfirmation === "boolean"
            ? saved.showCaptureConfirmation
            : DEFAULT_MOTIVATION_SETTINGS.showCaptureConfirmation,
        clearMonthTargetPercent:
          typeof saved.clearMonthTargetPercent === "number" &&
          saved.clearMonthTargetPercent > 0 &&
          saved.clearMonthTargetPercent <= 100
            ? saved.clearMonthTargetPercent
            : DEFAULT_MOTIVATION_SETTINGS.clearMonthTargetPercent,
        minEligibleAmount:
          typeof saved.minEligibleAmount === "number" &&
          saved.minEligibleAmount >= 0
            ? saved.minEligibleAmount
            : DEFAULT_MOTIVATION_SETTINGS.minEligibleAmount,
        includeOnlineMerchants:
          typeof saved.includeOnlineMerchants === "boolean"
            ? saved.includeOnlineMerchants
            : DEFAULT_MOTIVATION_SETTINGS.includeOnlineMerchants,
        excludedCategoryGroups: Array.isArray(saved.excludedCategoryGroups)
          ? saved.excludedCategoryGroups.filter(
              (s): s is string => typeof s === "string"
            )
          : [...DEFAULT_MOTIVATION_SETTINGS.excludedCategoryGroups],
        excludedMerchants: Array.isArray(saved.excludedMerchants)
          ? saved.excludedMerchants.filter(
              (s): s is string => typeof s === "string"
            )
          : [],
      };
    },

    async saveSettings(settings: MotivationSettings): Promise<void> {
      await setJson(KEY_SETTINGS, settings);
    },

    async getDismissedBannerIds(): Promise<string[]> {
      const saved = await getJson<string[]>(KEY_DISMISSED_BANNERS);
      return Array.isArray(saved) ? saved : [];
    },

    async dismissBanner(id: string): Promise<void> {
      const nextWrite = bannerWriteQueue.then(async () => {
        const existing = await this.getDismissedBannerIds();
        if (existing.includes(id)) {
          return;
        }
        await setJson(KEY_DISMISSED_BANNERS, [...existing, id]);
      });
      bannerWriteQueue = nextWrite.catch(() => {});
      return nextWrite;
    },

    async getLastDismissedRecapMonth(): Promise<string | null> {
      return getJson<string>(KEY_LAST_DISMISSED_RECAP_MONTH);
    },

    async dismissRecapMonth(monthKey: string): Promise<void> {
      await setJson(KEY_LAST_DISMISSED_RECAP_MONTH, monthKey);
    },

    async getCachedClearMonth(): Promise<ClearMonthSummary | null> {
      return getJson<ClearMonthSummary>(KEY_CACHED_CLEAR_MONTH);
    },

    async saveCachedClearMonth(summary: ClearMonthSummary): Promise<void> {
      await setJson(KEY_CACHED_CLEAR_MONTH, summary);
    },

    async getCachedRecap(): Promise<MonthRecap | null> {
      return getJson<MonthRecap>(KEY_CACHED_RECAP);
    },

    async saveCachedRecap(recap: MonthRecap | null): Promise<void> {
      if (!recap) {
        await sql.run("DELETE FROM motivation_state WHERE key = ?", [
          KEY_CACHED_RECAP,
        ]);
        return;
      }
      await setJson(KEY_CACHED_RECAP, recap);
    },
  };
}

export interface BuildWidgetSnapshotParams {
  nowIso: string;
  settings: MotivationSettings;
  weeksState: NotedWeeksState;
  clearMonth: ClearMonthSummary | null;
  notes: ReadonlyArray<PurchaseNote>;
}

export function buildWidgetSnapshot(
  params: BuildWidgetSnapshotParams
): WidgetSnapshot {
  const monthKey = params.clearMonth?.monthKey ?? params.nowIso.slice(0, 7);
  const monthLabel =
    params.clearMonth?.monthLabel ?? formatMonthName(monthKey);

  // Pick most recently matched note for the Home Screen widget's surprise reward line
  let latestMatched: PurchaseNote | null = null;
  for (const note of params.notes) {
    if (!note.claim) {
      continue;
    }
    if (
      !latestMatched ||
      note.claim.claimedAt > (latestMatched.claim?.claimedAt ?? "")
    ) {
      latestMatched = note;
    }
  }

  let lastMatchLine: string | null = null;
  if (latestMatched?.claim) {
    const storeName =
      latestMatched.store ??
      latestMatched.claim.matchedMerchantName ??
      "Purchase";
    const amt =
      latestMatched.claim.matchedAmount !== undefined
        ? `$${Math.abs(latestMatched.claim.matchedAmount).toFixed(2)}`
        : latestMatched.approximateAmount !== null
          ? `$${latestMatched.approximateAmount.toFixed(2)}`
          : null;
    lastMatchLine = amt
      ? `${storeName} · ${amt} · matched ✓`
      : `${storeName} · matched ✓`;
  }

  const asOfIso = params.clearMonth?.asOfIso ?? params.nowIso;
  const asOfLocalDate = toLocalDateKey(asOfIso);

  return {
    updatedAtIso: params.nowIso,
    asOfDateLabel: formatShortIsoDate(asOfLocalDate),
    monthKey,
    monthLabel,
    showWeeklyRun: params.settings.showWeeklyRun,
    showCaptureConfirmation: params.settings.showCaptureConfirmation,
    currentRun: params.weeksState.currentRun,
    bestRun: params.weeksState.bestRun,
    passAvailableThisMonth: params.weeksState.passAvailableThisMonth,
    currentWeekKey: params.weeksState.currentWeekKey,
    currentWeekNoted: params.weeksState.currentWeekNoted,
    clearMonthPercent: params.clearMonth?.percent ?? 0,
    clearMonthTargetPercent:
      params.clearMonth?.targetPercent ??
      params.settings.clearMonthTargetPercent,
    clearMonthNoted: params.clearMonth?.notedCount ?? 0,
    clearMonthEligible: params.clearMonth?.eligibleCount ?? 0,
    clearMonthClosed: params.clearMonth?.isRingClosed ?? false,
    hidePercent: params.clearMonth ? params.clearMonth.hidePercent : true,
    lastMatchLine,
  };
}

export { getLocalIsoDate };

export interface RefreshMotivationParams {
  monarch: Pick<MonarchClient, "getTransactions">;
  repo: Pick<NoteRepository, "listAll">;
  motivationStore: MotivationStore;
  syncWidgetSnapshot?: (snapshot: WidgetSnapshot) => Promise<void>;
  overrideSettings?: MotivationSettings;
  now?: Date;
  onLog?: (message: string, level?: "info" | "warn" | "error") => void;
}

/**
 * Refreshes the cached Clear Month summary (and previous-month recap when undismissed)
 * from Monarch transactions and pushes a fresh WidgetSnapshot to the shared App Group.
 */
export async function refreshMotivationFromMonarch(
  params: RefreshMotivationParams
): Promise<ClearMonthSummary | null> {
  const now = params.now ?? new Date();
  const localDate = getLocalIsoDate(now);
  const nowIso = now.toISOString();
  const currentMonthKey = localDate.slice(0, 7);
  const prevMonthKey = getPreviousMonthKey(currentMonthKey);

  const [settings, allNotes, dismissedRecapMonth, cachedRecap] =
    await Promise.all([
      params.overrideSettings
        ? Promise.resolve(params.overrideSettings)
        : params.motivationStore.getSettings(),
      params.repo.listAll(),
      params.motivationStore.getLastDismissedRecapMonth(),
      params.motivationStore.getCachedRecap(),
    ]);

  let summary: ClearMonthSummary | null = null;
  try {
    const currentBounds = getMonthDateBounds(currentMonthKey);
    const currentTxns = await params.monarch.getTransactions({
      startDate: currentBounds.startDate,
      endDate: currentBounds.endDate,
    });
    const unmatchedNotes = allNotes.filter((n) => !n.claim);
    summary = computeClearMonth({
      monthKey: currentMonthKey,
      nowIso,
      transactions: currentTxns,
      unmatchedNotes,
      settings,
    });
    await params.motivationStore.saveCachedClearMonth(summary);

    if (
      dismissedRecapMonth !== prevMonthKey &&
      cachedRecap?.monthKey !== prevMonthKey
    ) {
      const prevBounds = getMonthDateBounds(prevMonthKey);
      const prevTxns = await params.monarch.getTransactions({
        startDate: prevBounds.startDate,
        endDate: prevBounds.endDate,
      });
      const prevSummary = computeClearMonth({
        monthKey: prevMonthKey,
        nowIso,
        transactions: prevTxns,
        unmatchedNotes,
        settings,
      });
      if (prevSummary.notedCount > 0) {
        await params.motivationStore.saveCachedRecap(
          buildMonthRecap(prevSummary)
        );
      } else {
        await params.motivationStore.saveCachedRecap(null);
      }
    }
  } catch (err) {
    params.onLog?.(
      `Clear Month refresh skipped: ${err instanceof Error ? err.message : String(err)}`,
      "warn"
    );
    summary = await params.motivationStore.getCachedClearMonth();
  }

  if (params.syncWidgetSnapshot) {
    const weeksState = computeNotedWeeks(allNotes, localDate);
    const snapshot = buildWidgetSnapshot({
      nowIso,
      settings,
      weeksState,
      clearMonth: summary,
      notes: allNotes,
    });
    await params.syncWidgetSnapshot(snapshot).catch(() => {});
  }

  return summary;
}
