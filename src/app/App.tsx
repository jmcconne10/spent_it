import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type {
  MonarchAccount,
  MonarchCategory,
  MonarchClient,
} from "../monarch/types.ts";
import {
  DEFAULT_MOTIVATION_SETTINGS,
  getMonthDateBounds,
  getPreviousMonthKey,
} from "../motivation/clearMonth.ts";
import { computeThirtyDayMetrics } from "../motivation/metrics.ts";
import {
  buildWidgetSnapshot,
  getLocalIsoDate,
  refreshMotivationFromMonarch,
} from "../motivation/motivationStore.ts";
import {
  buildActiveMotivationBanners,
  computeNotedWeeks,
} from "../motivation/notedWeeks.ts";
import type {
  ClearMonthSummary,
  MonthRecap,
  MotivationBanner,
  MotivationSettings,
  NotedWeeksState,
  ThirtyDayMetrics,
} from "../motivation/types.ts";
import type { ParserEngine } from "../parser/types.ts";
import type {
  HomeSections,
  PurchaseNote,
  SyncMetadata,
} from "../storage/types.ts";
import { unlockWithBiometrics } from "./authSession.ts";
import { registerBackgroundSync } from "./backgroundSync.ts";
import { BottomTabBar, type AppTab } from "./components/BottomTabBar.tsx";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal.tsx";
import { appLog, getAppLogs } from "./debugLog.ts";
import { computeNextConfirmPreference } from "./deletePreference.ts";
import { createDemoRuntime } from "./demoMode.ts";
import { openMonarchApp, openMonarchTransaction } from "./monarchLinks.ts";
import { getAppRuntime, type AppRuntime } from "./runtime.ts";
import { EntryDetailScreen } from "./screens/EntryDetailScreen.tsx";
import { HomeScreen } from "./screens/HomeScreen.tsx";
import { LockScreen } from "./screens/LockScreen.tsx";
import { LoginScreen } from "./screens/LoginScreen.tsx";
import { QuickAddScreen } from "./screens/QuickAddScreen.tsx";
import { SettingsScreen } from "./screens/SettingsScreen.tsx";
import { SetupGuideScreen } from "./screens/SetupGuideScreen.tsx";
import { TransactionsScreen } from "./screens/TransactionsScreen.tsx";
import { WelcomeScreen } from "./screens/WelcomeScreen.tsx";
import { colors, radii, spacing } from "./theme.ts";
import {
  getStatusBucket,
  type TransactionFilterState,
} from "./transactionFilters.ts";

type OverlayScreen =
  | { name: "detail"; noteId: string }
  | { name: "quick_add" }
  | { name: "setup_guide" };

export function App() {
  const [runtime, setRuntime] = useState<AppRuntime | null>(null);
  const realRuntimeRef = useRef<AppRuntime | null>(null);
  const activeRuntimeRef = useRef<AppRuntime | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [startingDemo, setStartingDemo] = useState(false);
  const [authView, setAuthView] = useState<"welcome" | "login">("welcome");
  const [unlocked, setUnlocked] = useState(false);
  const [requireAppLock, setRequireAppLock] = useState(true);
  const [hasGeminiApiKey, setHasGeminiApiKey] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [monarch, setMonarch] = useState<MonarchClient | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("home");
  const [overlay, setOverlay] = useState<OverlayScreen | null>(null);
  const [transactionFilter, setTransactionFilter] =
    useState<TransactionFilterState>({
      status: "all",
      category: null,
      query: "",
    });
  const [allNotes, setAllNotes] = useState<PurchaseNote[]>([]);
  const [sections, setSections] = useState<HomeSections>({
    needsAttention: [],
    today: [],
    recent: [],
  });
  const [selectedNote, setSelectedNote] = useState<PurchaseNote | null>(null);
  const [accounts, setAccounts] = useState<MonarchAccount[]>([]);
  const [excludedAccountIds, setExcludedAccountIds] = useState<string[]>([]);
  const [confirmBeforeDelete, setConfirmBeforeDelete] = useState(true);
  const [pendingDeleteNote, setPendingDeleteNote] =
    useState<PurchaseNote | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [categories, setCategories] = useState<MonarchCategory[]>([]);
  const [syncMetadata, setSyncMetadata] = useState<SyncMetadata>({
    lastSyncSucceededAt: null,
    lastSyncError: null,
  });
  const [authExpired, setAuthExpired] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [defaultTagName, setDefaultTagName] = useState<string | null>(null);
  const [tagOverride, setTagOverride] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<ParserEngine>("gemini");
  const [baseGuide, setBaseGuide] = useState("");
  const [motivationSettings, setMotivationSettings] =
    useState<MotivationSettings>(DEFAULT_MOTIVATION_SETTINGS);
  const [clearMonth, setClearMonth] = useState<ClearMonthSummary | null>(null);
  const [weeksState, setWeeksState] = useState<NotedWeeksState>(() =>
    computeNotedWeeks([], getLocalIsoDate())
  );
  const [motivationBanners, setMotivationBanners] = useState<
    MotivationBanner[]
  >([]);
  const [monthRecap, setMonthRecap] = useState<MonthRecap | null>(null);
  const [captureToast, setCaptureToast] = useState<string | null>(null);
  const [todayIsoDate, setTodayIsoDate] = useState<string>(() =>
    getLocalIsoDate()
  );
  const appStateRef = useRef(AppState.currentState);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const excludedAccountIdsRef = useRef<string[]>([]);
  const accountWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const accountSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const deletingNoteIdRef = useRef<string | null>(null);

  const showCaptureToast = useCallback((message: string) => {
    setCaptureToast(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setCaptureToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (accountSyncTimerRef.current) {
        clearTimeout(accountSyncTimerRef.current);
      }
    };
  }, []);

  const attemptUnlock = useCallback(async (rt: AppRuntime) => {
    setUnlockError(null);
    const res = await unlockWithBiometrics(rt.biometrics);
    if (res.unlocked) {
      setUnlocked(true);
    } else {
      setUnlocked(false);
      setUnlockError(res.reason);
    }
  }, []);

  const reloadLocalState = useCallback(async (rt: AppRuntime) => {
    const now = new Date();
    const localDate = getLocalIsoDate(now);
    const nowIso = now.toISOString();
    const prevMonthKey = getPreviousMonthKey(localDate.slice(0, 7));

    const [
      nextSections,
      nextMeta,
      nextGuide,
      nextOverride,
      nextExcludedAccounts,
      nextConfirmBeforeDelete,
      nextRequireAppLock,
      nextGeminiKey,
      engine,
      allNotes,
      nextSettings,
      dismissedBanners,
      dismissedRecapMonth,
      cachedClearMonth,
      cachedRecap,
    ] = await Promise.all([
      rt.repo.getHomeSections(localDate),
      rt.repo.getSyncMetadata(),
      rt.guideStore.getBaseGuide(),
      rt.sessionStore.getTagNameOverride(),
      rt.sessionStore.getExcludedAccountIds(),
      rt.sessionStore.getConfirmBeforeDelete(),
      rt.sessionStore.getRequireAppLock(),
      rt.sessionStore.getGeminiApiKey(),
      rt.parser.getActiveEngine(),
      rt.repo.listAll(),
      rt.motivationStore.getSettings(),
      rt.motivationStore.getDismissedBannerIds(),
      rt.motivationStore.getLastDismissedRecapMonth(),
      rt.motivationStore.getCachedClearMonth(),
      rt.motivationStore.getCachedRecap(),
    ]);

    const nextWeeksState = computeNotedWeeks(allNotes, localDate);
    const nextBanners = buildActiveMotivationBanners({
      totalNotesCount: allNotes.length,
      weeksState: nextWeeksState,
      clearMonth: cachedClearMonth,
      showWeeklyRun: nextSettings.showWeeklyRun,
      dismissedBannerIds: dismissedBanners,
    });
    const activeRecap =
      cachedRecap &&
      cachedRecap.monthKey === prevMonthKey &&
      dismissedRecapMonth !== prevMonthKey &&
      cachedRecap.purchasesExplained > 0
        ? cachedRecap
        : null;

    if (activeRuntimeRef.current && activeRuntimeRef.current !== rt) {
      return;
    }

    setTodayIsoDate(localDate);
    setAllNotes(allNotes);
    setSections(nextSections);
    setSyncMetadata(nextMeta);
    setBaseGuide(nextGuide);
    setTagOverride(nextOverride);
    excludedAccountIdsRef.current = nextExcludedAccounts;
    setExcludedAccountIds(nextExcludedAccounts);
    setConfirmBeforeDelete(nextConfirmBeforeDelete);
    setRequireAppLock(nextRequireAppLock);
    setHasGeminiApiKey(Boolean(nextGeminiKey));
    setActiveEngine(engine);
    setMotivationSettings(nextSettings);
    setClearMonth(cachedClearMonth);
    setWeeksState(nextWeeksState);
    setMotivationBanners(nextBanners);
    setMonthRecap(activeRecap);

    const snapshot = buildWidgetSnapshot({
      nowIso,
      settings: nextSettings,
      weeksState: nextWeeksState,
      clearMonth: cachedClearMonth,
      notes: allNotes,
    });
    void rt.feedback.syncWidgetSnapshot(snapshot).catch(() => {});
  }, []);

  const refreshClearMonthFromMonarch = useCallback(
    async (
      rt: AppRuntime,
      client: MonarchClient,
      overrideSettings?: MotivationSettings
    ) => {
      await refreshMotivationFromMonarch({
        monarch: client,
        repo: rt.repo,
        motivationStore: rt.motivationStore,
        overrideSettings,
        onLog: appLog,
      });
    },
    []
  );

  const runFullSync = useCallback(
    async (rt: AppRuntime, client: MonarchClient) => {
      if (activeRuntimeRef.current && activeRuntimeRef.current !== rt) {
        return;
      }
      setRefreshing(true);
      try {
        await rt.drainSiriInbox();
        if (activeRuntimeRef.current !== rt) return;
        const sync = rt.createSync(client);
        const result = await sync.runSync();
        if (activeRuntimeRef.current !== rt) return;
        setAuthExpired(result.isAuthError);

        if (result.ok) {
          try {
            const [me, cats, accts] = await Promise.all([
              client.getMe(),
              client.getCategories(),
              client.getAccounts().catch((err) => {
                appLog(
                  `Accounts fetch skipped: ${err instanceof Error ? err.message : String(err)}`,
                  "warn"
                );
                return null;
              }),
            ]);
            if (activeRuntimeRef.current !== rt) return;
            setUserEmail(me.email);
            setDefaultTagName(`${me.firstName}'s note`);
            setCategories(cats);
            if (accts) {
              setAccounts(accts);
            }
          } catch {
            // Keep existing cached metadata on transient follow-up fetch errors.
          }
          if (activeRuntimeRef.current !== rt) return;
          await refreshClearMonthFromMonarch(rt, client);
        }
        if (activeRuntimeRef.current !== rt) return;
        await reloadLocalState(rt);
      } finally {
        if (!activeRuntimeRef.current || activeRuntimeRef.current === rt) {
          setRefreshing(false);
        }
      }
    },
    [refreshClearMonthFromMonarch, reloadLocalState]
  );

  const loadThirtyDayMetrics = useCallback(
    async (rt: AppRuntime, client: MonarchClient): Promise<ThirtyDayMetrics> => {
      const now = new Date();
      const localDate = getLocalIsoDate(now);
      const currentMonthKey = localDate.slice(0, 7);
      const prevMonthKey = getPreviousMonthKey(currentMonthKey);
      const currentBounds = getMonthDateBounds(currentMonthKey);
      const prevBounds = getMonthDateBounds(prevMonthKey);

      const [settings, allNotes, currentTxns, prevTxns] = await Promise.all([
        rt.motivationStore.getSettings(),
        rt.repo.listAll(),
        client.getTransactions({
          startDate: currentBounds.startDate,
          endDate: currentBounds.endDate,
        }),
        client.getTransactions({
          startDate: prevBounds.startDate,
          endDate: prevBounds.endDate,
        }),
      ]);

      return computeThirtyDayMetrics({
        nowIso: now.toISOString(),
        currentMonthKey,
        currentMonthTransactions: currentTxns,
        previousMonthTransactions: prevTxns,
        localNotes: allNotes,
        settings,
      });
    },
    []
  );

  const executeDeleteNote = useCallback(
    async (
      rt: AppRuntime,
      client: MonarchClient,
      note: PurchaseNote,
      nextConfirmPref?: boolean
    ) => {
      if (deletingNoteIdRef.current) {
        return;
      }
      deletingNoteIdRef.current = note.id;
      setDeletingNoteId(note.id);
      try {
        const sync = rt.createSync(client);
        await sync.deleteNote(note.id);
        if (
          nextConfirmPref !== undefined &&
          nextConfirmPref !== confirmBeforeDelete
        ) {
          await rt.sessionStore.setConfirmBeforeDelete(nextConfirmPref);
          setConfirmBeforeDelete(nextConfirmPref);
        }
        setPendingDeleteNote(null);
        setOpenSwipeId(null);
        setSelectedNote((current) =>
          current && current.id === note.id ? null : current
        );
        setOverlay((current) =>
          current?.name === "detail" && current.noteId === note.id
            ? null
            : current
        );
        await reloadLocalState(rt);
      } catch (err) {
        setPendingDeleteNote(null);
        setOpenSwipeId(null);
        Alert.alert(
          "Delete Failed",
          err instanceof Error ? err.message : "Could not delete entry."
        );
      } finally {
        deletingNoteIdRef.current = null;
        setDeletingNoteId(null);
      }
    },
    [confirmBeforeDelete, reloadLocalState]
  );

  const requestDeleteNote = useCallback(
    (rt: AppRuntime, client: MonarchClient, note: PurchaseNote) => {
      if (deletingNoteIdRef.current) {
        return;
      }
      if (confirmBeforeDelete) {
        setPendingDeleteNote(note);
        return;
      }
      void executeDeleteNote(rt, client, note);
    },
    [confirmBeforeDelete, executeDeleteNote]
  );

  const enterDemoMode = useCallback(async () => {
    const realRt = realRuntimeRef.current;
    if (!realRt || startingDemo) {
      return;
    }
    setStartingDemo(true);
    try {
      const demo = await createDemoRuntime();
      const demoAppRuntime: AppRuntime = {
        sessionStore: demo.sessionStore,
        biometrics: realRt.biometrics,
        repo: demo.repo,
        motivationStore: demo.motivationStore,
        feedback: {
          triggerSuccessHaptic: () => realRt.feedback.triggerSuccessHaptic(),
          // Never overwrite the real user's Lock Screen / Home Screen widget snapshot from Demo Mode
          syncWidgetSnapshot: async () => {},
        },
        guideStore: demo.guideStore,
        parser: demo.parser,
        createMonarch: async () => demo.monarch,
        createSync: () => demo.sync,
        drainSiriInbox: async () => 0,
      };
      activeRuntimeRef.current = demoAppRuntime;
      setDemoMode(true);
      setRuntime(demoAppRuntime);
      setMonarch(demo.monarch);
      setToken("demo-token");
      setAuthExpired(false);
      setActiveTab("home");
      setOverlay(null);
      setSelectedNote(null);
      setOpenSwipeId(null);
      setTransactionFilter({ status: "all", category: null, query: "" });
      await runFullSync(demoAppRuntime, demo.monarch);
    } finally {
      setStartingDemo(false);
    }
  }, [runFullSync, startingDemo]);

  const resetToSignedOutView = useCallback(
    async (targetRt: AppRuntime, clearToken: boolean) => {
      if (accountSyncTimerRef.current) {
        clearTimeout(accountSyncTimerRef.current);
        accountSyncTimerRef.current = null;
      }
      if (clearToken) {
        await targetRt.sessionStore.clearToken();
      }
      const freshClient = await targetRt.createMonarch();
      activeRuntimeRef.current = targetRt;
      setDemoMode(false);
      setRuntime(targetRt);
      setToken(null);
      setMonarch(freshClient);
      setAccounts([]);
      setCategories([]);
      setUserEmail(null);
      setDefaultTagName(null);
      setAuthExpired(false);
      setActiveTab("home");
      setOverlay(null);
      setSelectedNote(null);
      setOpenSwipeId(null);
      setAuthView("login");
      setTransactionFilter({ status: "all", category: null, query: "" });
      await reloadLocalState(targetRt);
    },
    [reloadLocalState]
  );

  const exitDemoMode = useCallback(async () => {
    const realRt = realRuntimeRef.current;
    if (!realRt) {
      return;
    }
    await resetToSignedOutView(realRt, false);
  }, [resetToSignedOutView]);

  // Initial startup
  useEffect(() => {
    let active = true;
    getAppRuntime().then(async (rt) => {
      if (!active) return;
      realRuntimeRef.current = rt;
      activeRuntimeRef.current = rt;
      setRuntime(rt);
      await registerBackgroundSync().catch(() => {});

      const [shouldLock, storedToken] = await Promise.all([
        rt.sessionStore.getRequireAppLock(),
        rt.sessionStore.getToken(),
      ]);
      setRequireAppLock(shouldLock);
      if (shouldLock && storedToken) {
        await attemptUnlock(rt);
      } else {
        setUnlocked(true);
      }

      const client = await rt.createMonarch(storedToken ?? undefined);
      setToken(storedToken);
      setMonarch(client);
      await reloadLocalState(rt);
      if (storedToken) {
        await runFullSync(rt, client);
      }
    });
    return () => {
      active = false;
    };
  }, [attemptUnlock, reloadLocalState, runFullSync]);

  // Re-sync when returning to foreground
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const wasBackground =
        appStateRef.current === "background" ||
        appStateRef.current === "inactive";
      appStateRef.current = nextState;

      if (wasBackground && nextState === "active" && runtime && !demoMode) {
        if (monarch && token) {
          void runFullSync(runtime, monarch);
        }
      }
    });
    return () => sub.remove();
  }, [runtime, monarch, token, demoMode, runFullSync]);

  if (!runtime || !monarch) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        {demoMode ? (
          <View style={styles.demoBanner}>
            <Text style={styles.demoBannerText}>
              Demo Mode · Offline Sample Data
            </Text>
            <Pressable
              style={styles.demoBannerBtn}
              onPress={() => void exitDemoMode()}
            >
              <Text style={styles.demoBannerBtnText}>Exit &amp; Sign In</Text>
            </Pressable>
          </View>
        ) : null}
        {!unlocked ? (
          <LockScreen
            errorMessage={unlockError}
            onUnlock={() => void attemptUnlock(runtime)}
          />
        ) : !token ? (
          authView === "welcome" ? (
            <WelcomeScreen
              startingDemo={startingDemo}
              onSignIn={() => setAuthView("login")}
              onStartDemo={() => void enterDemoMode()}
            />
          ) : (
            <LoginScreen
              monarch={monarch}
              onAuthenticated={async (newToken) => {
                await runtime.sessionStore.setToken(newToken);
                const authedClient = await runtime.createMonarch(newToken);
                setToken(newToken);
                setMonarch(authedClient);
                setAuthExpired(false);
                await runFullSync(runtime, authedClient);
              }}
              onStartDemo={() => void enterDemoMode()}
              onBack={() => setAuthView("welcome")}
            />
          )
        ) : overlay?.name === "setup_guide" ? (
          <SetupGuideScreen onBack={() => setOverlay(null)} />
        ) : overlay?.name === "quick_add" ? (
          <QuickAddScreen
            onSaveRawNote={async (rawText) => {
              const wasFirstOfWeek = !weeksState.currentWeekNoted;
              await runtime.repo.createRawNote({
                rawText,
                capturedAt: new Date().toISOString(),
              });
              void runtime.feedback.triggerSuccessHaptic().catch(() => {});
              if (motivationSettings.showCaptureConfirmation) {
                const nextRun = wasFirstOfWeek
                  ? weeksState.currentRun + 1
                  : weeksState.currentRun;
                const unit = nextRun === 1 ? "week" : "weeks";
                showCaptureToast(
                  wasFirstOfWeek &&
                    motivationSettings.showWeeklyRun &&
                    nextRun > 0
                    ? `Noted · ${nextRun} ${unit} running`
                    : "Noted"
                );
              }
              await reloadLocalState(runtime);
              void runFullSync(runtime, monarch);
            }}
            onCancel={() => setOverlay(null)}
          />
        ) : overlay?.name === "detail" && selectedNote ? (
          <EntryDetailScreen
            note={selectedNote}
            categories={categories}
            excludedAccountIds={excludedAccountIds}
            monarch={monarch}
            onSaveEdits={async (updates) => {
              const sync = runtime.createSync(monarch);
              const updated = await sync.editNote(selectedNote.id, updates);
              await reloadLocalState(runtime);
              if (updated.status === "parsed_pending_match") {
                void runFullSync(runtime, monarch);
              }
            }}
            onConfirmTie={async () => {
              const sync = runtime.createSync(monarch);
              await sync.confirmTie(selectedNote.id);
              await reloadLocalState(runtime);
            }}
            onLinkTransaction={async (txnId) => {
              const sync = runtime.createSync(monarch);
              await sync.linkTransaction(selectedNote.id, txnId);
              await reloadLocalState(runtime);
            }}
            onUnlinkTransaction={async () => {
              const sync = runtime.createSync(monarch);
              await sync.unlinkTransaction(selectedNote.id);
              await reloadLocalState(runtime);
              void runFullSync(runtime, monarch);
            }}
            onRefreshMatched={async () => {
              const noteId = selectedNote.id;
              const sync = runtime.createSync(monarch);
              const refreshed = await sync.refreshMatchedNote(noteId);
              setSelectedNote((current) =>
                current && current.id === noteId ? refreshed : current
              );
              await reloadLocalState(runtime);
            }}
            onOpenMonarchTransaction={(txnId) => {
              void openMonarchTransaction(txnId, Linking);
            }}
            deleting={deletingNoteId === selectedNote.id}
            onRequestDelete={(targetNote) =>
              requestDeleteNote(runtime, monarch, targetNote)
            }
            onBack={() => {
              setSelectedNote(null);
              setOverlay(null);
            }}
          />
        ) : (
          <View style={styles.tabContainer}>
            <View style={styles.tabContent}>
              {activeTab === "transactions" ? (
                <TransactionsScreen
                  notes={allNotes}
                  categories={categories}
                  filter={transactionFilter}
                  onChangeFilter={setTransactionFilter}
                  refreshing={refreshing}
                  captureToast={captureToast}
                  openSwipeId={openSwipeId}
                  deletingNoteId={deletingNoteId}
                  onOpenSwipeChange={setOpenSwipeId}
                  onRefresh={() => void runFullSync(runtime, monarch)}
                  onSelectNote={(note) => {
                    setSelectedNote(note);
                    setOverlay({ name: "detail", noteId: note.id });
                  }}
                  onDeleteNote={(targetNote) =>
                    requestDeleteNote(runtime, monarch, targetNote)
                  }
                  onQuickAdd={() => setOverlay({ name: "quick_add" })}
                />
              ) : activeTab === "settings" ? (
                <SettingsScreen
                  demoMode={demoMode}
                  userEmail={userEmail}
                  defaultTagName={defaultTagName}
                  tagOverride={tagOverride}
                  activeEngine={activeEngine}
                  hasGeminiApiKey={hasGeminiApiKey}
                  requireAppLock={requireAppLock}
                  baseCategoryGuide={baseGuide}
                  logs={getAppLogs()}
                  motivationSettings={motivationSettings}
                  confirmBeforeDelete={confirmBeforeDelete}
                  accounts={accounts}
                  excludedAccountIds={excludedAccountIds}
                  onSaveGeminiApiKey={async (apiKey) => {
                    await runtime.sessionStore.setGeminiApiKey(apiKey);
                    setHasGeminiApiKey(Boolean(apiKey?.trim()));
                    setActiveEngine(await runtime.parser.getActiveEngine());
                  }}
                  onSaveRequireAppLock={async (next) => {
                    await runtime.sessionStore.setRequireAppLock(next);
                    setRequireAppLock(next);
                  }}
                  onSaveConfirmBeforeDelete={async (next) => {
                    await runtime.sessionStore.setConfirmBeforeDelete(next);
                    setConfirmBeforeDelete(next);
                  }}
                  onToggleExcludedAccount={async (accountId, enabled) => {
                    const prev = excludedAccountIdsRef.current;
                    const next = enabled
                      ? prev.filter((id) => id !== accountId)
                      : prev.includes(accountId)
                        ? prev
                        : [...prev, accountId];
                    excludedAccountIdsRef.current = next;
                    setExcludedAccountIds(next);

                    const writeOp = accountWriteQueueRef.current.then(() =>
                      runtime.sessionStore.setExcludedAccountIds(next)
                    );
                    accountWriteQueueRef.current = writeOp.catch(() => {});
                    await writeOp;

                    if (accountSyncTimerRef.current) {
                      clearTimeout(accountSyncTimerRef.current);
                    }
                    accountSyncTimerRef.current = setTimeout(() => {
                      accountSyncTimerRef.current = null;
                      void runFullSync(runtime, monarch);
                    }, 350);
                  }}
                  onSaveMotivationSettings={async (next) => {
                    await runtime.motivationStore.saveSettings(next);
                    setMotivationSettings(next);
                    await refreshClearMonthFromMonarch(runtime, monarch, next);
                    await reloadLocalState(runtime);
                  }}
                  onLoadThirtyDayMetrics={() =>
                    loadThirtyDayMetrics(runtime, monarch)
                  }
                  onSaveTagOverride={async (next) => {
                    await runtime.sessionStore.setTagNameOverride(next);
                    setTagOverride(next);
                  }}
                  onSaveBaseGuide={async (markdown) => {
                    await runtime.guideStore.importBaseGuide(markdown);
                    setBaseGuide(await runtime.guideStore.getBaseGuide());
                  }}
                  onResetBaseGuide={async () => {
                    await runtime.guideStore.resetBaseGuide();
                    setBaseGuide(await runtime.guideStore.getBaseGuide());
                  }}
                  onImportBaseGuide={async () => {
                    const picked = await DocumentPicker.getDocumentAsync({
                      type: ["text/markdown", "text/plain", "*/*"],
                      copyToCacheDirectory: true,
                    });
                    if (picked.canceled || !picked.assets[0]) {
                      return;
                    }
                    const file = new File(picked.assets[0].uri);
                    const content = await file.text();
                    await runtime.guideStore.importBaseGuide(content);
                    setBaseGuide(await runtime.guideStore.getBaseGuide());
                  }}
                  onOpenSetupGuide={() => setOverlay({ name: "setup_guide" })}
                  onSignOut={async () => {
                    if (demoMode) {
                      await exitDemoMode();
                      return;
                    }
                    await resetToSignedOutView(runtime, true);
                  }}
                />
              ) : (
                <HomeScreen
                  sections={sections}
                  waitingNotes={allNotes
                    .filter((n) => getStatusBucket(n.status) === "waiting")
                    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))}
                  totalNotesCount={allNotes.length}
                  categories={categories}
                  syncMetadata={syncMetadata}
                  authExpired={authExpired}
                  refreshing={refreshing}
                  clearMonth={clearMonth}
                  weeksState={weeksState}
                  showWeeklyRun={motivationSettings.showWeeklyRun}
                  motivationBanners={motivationBanners}
                  monthRecap={monthRecap}
                  captureToast={captureToast}
                  todayIsoDate={todayIsoDate}
                  openSwipeId={openSwipeId}
                  deletingNoteId={deletingNoteId}
                  onOpenSwipeChange={setOpenSwipeId}
                  onDismissBanner={(id) => {
                    void runtime.motivationStore
                      .dismissBanner(id)
                      .then(() => reloadLocalState(runtime));
                  }}
                  onDismissRecap={(monthKey) => {
                    void runtime.motivationStore
                      .dismissRecapMonth(monthKey)
                      .then(() => reloadLocalState(runtime));
                  }}
                  onRefresh={() => void runFullSync(runtime, monarch)}
                  onSelectNote={(note) => {
                    setSelectedNote(note);
                    setOverlay({ name: "detail", noteId: note.id });
                  }}
                  onDeleteNote={(targetNote) =>
                    requestDeleteNote(runtime, monarch, targetNote)
                  }
                  onQuickAdd={() => setOverlay({ name: "quick_add" })}
                  onViewAllTransactions={() => setActiveTab("transactions")}
                  onOpenMonarch={() => void openMonarchApp(Linking)}
                  onReLogin={async () => {
                    await resetToSignedOutView(runtime, true);
                  }}
                />
              )}
            </View>
            <BottomTabBar
              activeTab={activeTab}
              needsAttentionCount={sections.needsAttention.length}
              onSelectTab={(tab) => {
                setOpenSwipeId(null);
                setActiveTab(tab);
              }}
            />
          </View>
        )}
        <DeleteConfirmModal
          note={pendingDeleteNote}
          deleting={
            pendingDeleteNote !== null &&
            deletingNoteId === pendingDeleteNote.id
          }
          onConfirm={(keepShowingConfirmation) => {
            if (!pendingDeleteNote || deletingNoteIdRef.current) {
              return;
            }
            const nextPref = computeNextConfirmPreference(
              confirmBeforeDelete,
              keepShowingConfirmation,
              "confirm"
            );
            void executeDeleteNote(
              runtime,
              monarch,
              pendingDeleteNote,
              nextPref
            );
          }}
          onCancel={() => {
            if (!deletingNoteIdRef.current) {
              setPendingDeleteNote(null);
              setOpenSwipeId(null);
            }
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  tabContainer: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  demoBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.warningBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    gap: spacing.sm,
  },
  demoBannerText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.warning,
    flex: 1,
  },
  demoBannerBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  demoBannerBtnText: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: "600",
  },
});
