import * as Crypto from 'expo-crypto';
import type * as SQLite from 'expo-sqlite';

export type OutboxStatus = 'pending' | 'synced' | 'failed';

export interface OutboxRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  operation: 'create' | 'update' | 'delete' | 'submit' | 'release' | 'schedule';
  payload_json: string;
  idempotency_key: string;
  status: OutboxStatus;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Enqueues a local mutation into `sync_outbox` with a unique idempotency key.
 * Does NOT transmit to any remote server (cloud sync is postponed to Phase 3).
 */
export async function enqueueOutbox(
  db: SQLite.SQLiteDatabase,
  input: {
    entityType: string;
    entityId: string;
    operation: 'create' | 'update' | 'delete' | 'submit' | 'release' | 'schedule';
    payload: unknown;
    idempotencyKey?: string;
    status?: OutboxStatus;
  }
): Promise<string> {
  const id = Crypto.randomUUID();
  const key = input.idempotencyKey || `${input.entityType}:${input.entityId}:${Crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT OR IGNORE INTO sync_outbox
      (id, entity_type, entity_id, operation, payload_json, idempotency_key, status, retry_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    id,
    input.entityType,
    input.entityId,
    input.operation,
    JSON.stringify(input.payload),
    key,
    input.status || 'pending',
    now,
    now
  );
  return key;
}

export async function getPendingOutboxCount(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE status = 'pending'`
  );
  return row?.cnt ?? 0;
}

export async function getOutboxItems(db: SQLite.SQLiteDatabase): Promise<OutboxRecord[]> {
  return db.getAllAsync<OutboxRecord>(
    `SELECT * FROM sync_outbox WHERE status IN ('pending', 'failed') ORDER BY created_at DESC`
  );
}

export async function markOutboxSynced(db: SQLite.SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    `UPDATE sync_outbox SET status = 'synced', last_error = NULL, updated_at = ? WHERE id = ?`,
    new Date().toISOString(),
    id
  );
}

export async function markOutboxFailed(db: SQLite.SQLiteDatabase, id: string, message?: string): Promise<void> {
  await db.runAsync(
    `UPDATE sync_outbox SET status = 'failed', last_error = ?, retry_count = retry_count + 1, updated_at = ? WHERE id = ?`,
    message?.slice(0, 500) || null,
    new Date().toISOString(),
    id
  );
}
