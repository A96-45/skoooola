import { IS_DEV_TESTING } from '../config/env';
import type * as SQLite from 'expo-sqlite';
import { supabase } from './supabaseClient';
import { withSerializedTransaction } from './database/LocalDatabase';

type NotificationRow = {
  id: string;
  class_unit_id: string | null;
  category: string;
  title: string;
  body: string;
  payload: Record<string, any> | null;
  created_at: string;
  read_at: string | null;
};

const inFlight = new Map<string, Promise<void>>();

export async function syncUserNotifications(
  db: SQLite.SQLiteDatabase,
  userId: string,
): Promise<void> {
  const existing = inFlight.get(userId);
  if (existing) return existing;
  const syncTask = syncUserNotificationsOnce(db, userId).finally(() => inFlight.delete(userId));
  inFlight.set(userId, syncTask);
  return syncTask;
}

async function syncUserNotificationsOnce(
  db: SQLite.SQLiteDatabase,
  userId: string,
): Promise<void> {
  if (IS_DEV_TESTING) return;
  try {
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user?.id !== userId) return;
    const { error: enrollmentRepairError } = await supabase.rpc('sync_my_class_unit_enrollments');
    if (enrollmentRepairError) {
      console.warn('Could not repair active unit enrollments before notification sync:', enrollmentRepairError.message);
    }
    const { data, error } = await supabase
      .from('user_notifications')
      .select('id, class_unit_id, category, title, body, payload, created_at, read_at')
      .eq('recipient_user_id', userId)
      .order('created_at', { ascending: false });
    if (error || !data) return;
    await withSerializedTransaction(db, async () => {
      for (const notification of data as NotificationRow[]) {
        await db.runAsync(
          `INSERT INTO alerts
             (id, unit_id, title, body, created_at, read, type, recipient_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             unit_id = excluded.unit_id, title = excluded.title, body = excluded.body,
             created_at = excluded.created_at, read = MAX(alerts.read, excluded.read),
             type = excluded.type, recipient_user_id = excluded.recipient_user_id`,
          notification.id, notification.class_unit_id, notification.title,
          notification.body, notification.created_at, notification.read_at ? 1 : 0,
          notification.category, userId,
        );
        const assignment = notification.payload?.assignment;
        if (notification.category === 'assignment' && assignment?.id && assignment?.unit_id) {
          await db.runAsync(
            `INSERT INTO assignments
               (id, unit_id, unit_code, title, instructions, task_docs_json, type, due_date, created_at, max_attempts, late_cutoff_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               unit_code = excluded.unit_code, title = excluded.title,
               instructions = excluded.instructions, task_docs_json = excluded.task_docs_json,
               type = excluded.type, due_date = excluded.due_date, max_attempts = excluded.max_attempts,
               late_cutoff_at = excluded.late_cutoff_at`,
            assignment.id,
            assignment.unit_id,
            assignment.unit_code || '',
            assignment.title,
            assignment.instructions || '',
            JSON.stringify(assignment.task_docs || []),
            assignment.type === 'group' ? 'group' : 'individual',
            assignment.due_date,
            assignment.created_at || notification.created_at,
            Math.max(1, Math.min(10, Number(assignment.max_attempts) || 1)),
            assignment.late_cutoff_at || assignment.due_date,
          );
          if (assignment.type === 'group' && Array.isArray(assignment.groups)) {
            await db.runAsync(
              `INSERT OR IGNORE INTO unit_group_sets (id, unit_id, name, published, groups_json, assignment_id)
               VALUES (?, ?, ?, 1, ?, ?)`,
              `assignment-groups-${assignment.id}`, assignment.unit_id,
              `${assignment.title} Groups`, JSON.stringify(assignment.groups), assignment.id,
            );
            await db.runAsync(
              `UPDATE unit_group_sets SET groups_json = ?, published = 1
               WHERE assignment_id = ? AND unit_id = ?`,
              JSON.stringify(assignment.groups), assignment.id, assignment.unit_id,
            );
          }
        }
      }
    });
  } catch {
    // Local data remains usable while offline; the next focus/fetch retries sync.
  }
}
