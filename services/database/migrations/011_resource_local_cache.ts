import type * as SQLite from 'expo-sqlite';

export const MIGRATION_011_VERSION = 11;

export async function applyMigration011(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(unit_resources)');
  await db.withTransactionAsync(async () => {
    if (!columns.some((column) => column.name === 'local_uri')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN local_uri TEXT');
    }
    if (!columns.some((column) => column.name === 'cached_user_id')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN cached_user_id TEXT');
    }
    if (!columns.some((column) => column.name === 'cached_at')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN cached_at TEXT');
    }
    await db.runAsync(
      `INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_011_VERSION,
      '011_resource_local_cache',
    );
  });
}
