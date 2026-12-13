import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { fetchMyClassDetails } from '../repositories/ClassRepository';
import { getLocalSession } from '../database/LocalDatabase';
import { syncStudentUnitResourceDownloads } from '../UnitResourceCache';
import { flushOutboxToSupabase } from './SupabaseSyncService';

const BACKGROUND_SYNC_TASK = 'skoola-student-background-sync';
let activeSync: Promise<void> | null = null;

/** Refreshes the local student cache and pending submissions when a connection is available. */
export function syncStudentData(): Promise<void> {
  if (activeSync) return activeSync;
  activeSync = (async () => {
    const session = await getLocalSession();
    if (!session || session.role !== 'student') return;
    await flushOutboxToSupabase();
    await fetchMyClassDetails();
    await syncStudentUnitResourceDownloads(session.id);
  })().finally(() => {
    activeSync = null;
  });
  return activeSync;
}

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    await syncStudentData();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    console.warn('Student background sync will retry later:', error);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerStudentBackgroundSync(): Promise<void> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
  if (!registered) {
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 60 });
  }
}
