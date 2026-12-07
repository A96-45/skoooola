import type * as SQLite from 'expo-sqlite';

export const MIGRATION_013_VERSION = 13;

export async function applyMigration013(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(submissions)');
  await db.withTransactionAsync(async () => {
    if (!columns.some((column) => column.name === 'sync_status')) {
      await db.execAsync("ALTER TABLE submissions ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'submitted'");
    }
    if (!columns.some((column) => column.name === 'remote_files_json')) {
      await db.execAsync("ALTER TABLE submissions ADD COLUMN remote_files_json TEXT NOT NULL DEFAULT '[]'");
    }
    await db.runAsync('INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)', MIGRATION_013_VERSION, '013_submission_sync_status');
  });
}
