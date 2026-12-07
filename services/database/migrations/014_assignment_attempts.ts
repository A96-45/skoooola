import type * as SQLite from 'expo-sqlite';

export const MIGRATION_014_VERSION = 14;

export async function applyMigration014(db: SQLite.SQLiteDatabase): Promise<void> {
  const assignmentColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(assignments)');
  const submissionColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(submissions)');
  const outboxColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sync_outbox)');
  await db.withTransactionAsync(async () => {
    if (!assignmentColumns.some((column) => column.name === 'max_attempts')) {
      await db.execAsync('ALTER TABLE assignments ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 1');
    }
    if (!assignmentColumns.some((column) => column.name === 'late_cutoff_at')) {
      await db.execAsync('ALTER TABLE assignments ADD COLUMN late_cutoff_at TEXT');
    }
    if (!submissionColumns.some((column) => column.name === 'attempt_number')) {
      await db.execAsync('ALTER TABLE submissions ADD COLUMN attempt_number INTEGER NOT NULL DEFAULT 1');
    }
    if (!submissionColumns.some((column) => column.name === 'group_id')) {
      await db.execAsync('ALTER TABLE submissions ADD COLUMN group_id TEXT');
    }
    if (!submissionColumns.some((column) => column.name === 'offline_delivery')) {
      await db.execAsync('ALTER TABLE submissions ADD COLUMN offline_delivery INTEGER NOT NULL DEFAULT 0');
    }
    if (!submissionColumns.some((column) => column.name === 'late_submission')) {
      await db.execAsync('ALTER TABLE submissions ADD COLUMN late_submission INTEGER NOT NULL DEFAULT 0');
    }
    if (!outboxColumns.some((column) => column.name === 'last_error')) {
      await db.execAsync('ALTER TABLE sync_outbox ADD COLUMN last_error TEXT');
    }
    await db.runAsync('INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)', MIGRATION_014_VERSION, '014_assignment_attempts');
  });
}
