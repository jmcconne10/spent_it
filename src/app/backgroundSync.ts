import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { refreshMotivationFromMonarch } from "../motivation/motivationStore.ts";
import { appLog } from "./debugLog.ts";
import { getAppRuntime } from "./runtime.ts";

export const BACKGROUND_SYNC_TASK = "SPENT_IT_BACKGROUND_SYNC";

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const runtime = await getAppRuntime();
    await runtime.drainSiriInbox();
    const token = await runtime.sessionStore.getToken();
    if (!token) {
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    const monarch = await runtime.createMonarch(token);
    const sync = runtime.createSync(monarch);
    const result = await sync.runSync();
    if (result.ok) {
      await refreshMotivationFromMonarch({
        monarch,
        repo: runtime.repo,
        motivationStore: runtime.motivationStore,
        syncWidgetSnapshot: (snap) =>
          runtime.feedback.syncWidgetSnapshot(snap),
        onLog: appLog,
      });
    }
    return result.ok
      ? BackgroundTask.BackgroundTaskResult.Success
      : BackgroundTask.BackgroundTaskResult.Failed;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync(): Promise<void> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
    return;
  }
  const alreadyRegistered =
    await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
  if (!alreadyRegistered) {
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: 15,
    });
  }
}
