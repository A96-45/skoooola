import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from './database/LocalDatabase';
import { supabase } from './supabaseClient';

const inFlight = new Map<string, Promise<void>>();
const resourceInFlight = new Map<string, Promise<string | null>>();

type ResourceRow = {
  id: string; storage_path: string; file_name: string; mime_type: string | null;
  local_uri: string | null; cached_user_id: string | null;
};

function extensionFor(fileName: string, mimeType: string | null): string {
  const fromName = fileName.match(/\.[a-z0-9]{1,8}$/i)?.[0];
  if (fromName) return fromName.toLowerCase();
  if (mimeType === 'application/pdf') return '.pdf';
  if (mimeType?.startsWith('image/')) return mimeType === 'image/png' ? '.png' : '.jpg';
  if (mimeType?.includes('wordprocessingml')) return '.docx';
  if (mimeType?.includes('presentationml')) return '.pptx';
  return '.doc';
}

async function cacheResource(userId: string, row: ResourceRow): Promise<string | null> {
  const root = FileSystem.documentDirectory;
  if (!root) return null;
  if (row.local_uri && row.cached_user_id === userId) {
    const info = await FileSystem.getInfoAsync(row.local_uri).catch(() => null);
    if (info?.exists) return row.local_uri;
  }
  const directory = `${root}skola-resource-cache/${userId}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const { data, error } = await supabase.storage
    .from('unit-resources')
    .createSignedUrl(row.storage_path, 60);
  if (error || !data?.signedUrl) return null;
  const destination = `${directory}${row.id}${extensionFor(row.file_name, row.mime_type)}`;
  const result = await FileSystem.downloadAsync(data.signedUrl, destination);
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(destination, { idempotent: true });
    return null;
  }
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE unit_resources SET local_uri = ?, cached_user_id = ?, cached_at = ?
     WHERE id = ? AND storage_path = ?`,
    destination, userId, new Date().toISOString(), row.id, row.storage_path,
  );
  return destination;
}

function cacheResourceOnce(userId: string, row: ResourceRow): Promise<string | null> {
  const key = `${userId}:${row.id}`;
  const existing = resourceInFlight.get(key);
  if (existing) return existing;
  const task = cacheResource(userId, row).finally(() => resourceInFlight.delete(key));
  resourceInFlight.set(key, task);
  return task;
}

/** Cache one requested attachment without waiting for unrelated unit files. */
export async function ensureStudentUnitResourceCached(
  userId: string,
  resourceId: string,
): Promise<string | null> {
  const task = (async () => {
    const db = await getDatabase();
    const row = await db.getFirstAsync<ResourceRow>(
      `SELECT r.id, r.storage_path, r.file_name, r.mime_type, r.local_uri, r.cached_user_id
       FROM unit_resources r
       JOIN unit_enrollments ue ON ue.unit_id = r.unit_id
       JOIN class_members cm ON cm.id = ue.member_id
       WHERE r.id = ? AND cm.user_id = ? AND r.storage_path IS NOT NULL`,
      resourceId, userId,
    );
    return row ? cacheResourceOnce(userId, row) : null;
  })();
  return task;
}

/** Downloads newly synced resources quietly into app-private storage for offline reading. */
export async function syncStudentUnitResourceDownloads(userId: string): Promise<void> {
  const existing = inFlight.get(userId);
  if (existing) return existing;
  const task = (async () => {
    const root = FileSystem.documentDirectory;
    if (!root) return;
    const db = await getDatabase();
    const directory = `${root}skola-resource-cache/${userId}/`;
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    const rows = await db.getAllAsync<ResourceRow>(
      `SELECT DISTINCT r.id, r.storage_path, r.file_name, r.mime_type,
              r.local_uri, r.cached_user_id
       FROM unit_resources r
       JOIN unit_enrollments ue ON ue.unit_id = r.unit_id
       JOIN class_members cm ON cm.id = ue.member_id
       WHERE cm.user_id = ? AND r.storage_path IS NOT NULL`, userId,
    );
    for (let offset = 0; offset < rows.length; offset += 3) {
      await Promise.all(rows.slice(offset, offset + 3).map(async (row) => {
        try {
          await cacheResourceOnce(userId, row);
        } catch {
          // Offline or transient storage errors are retried on the next sync/foreground.
        }
      }));
    }
  })().finally(() => inFlight.delete(userId));
  inFlight.set(userId, task);
  return task;
}

export async function getCachedStudentResourceUri(
  userId: string,
  resourceId: string,
): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ local_uri: string; storage_path: string }>(
    `SELECT r.local_uri, r.storage_path FROM unit_resources r
     JOIN unit_enrollments ue ON ue.unit_id = r.unit_id
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE r.id = ? AND cm.user_id = ? AND r.cached_user_id = ?`,
    resourceId, userId, userId,
  );
  if (!row?.local_uri) return null;
  const info = await FileSystem.getInfoAsync(row.local_uri);
  return info.exists ? row.local_uri : null;
}

export async function clearStudentUnitResourceCache(userId: string): Promise<void> {
  const root = FileSystem.documentDirectory;
  if (root) {
    await FileSystem.deleteAsync(`${root}skola-resource-cache/${userId}/`, { idempotent: true });
  }
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE unit_resources SET local_uri = NULL, cached_user_id = NULL, cached_at = NULL
     WHERE cached_user_id = ?`, userId,
  );
}
