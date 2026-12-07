import type * as SQLite from 'expo-sqlite';

export const MIGRATION_009_VERSION = 9;

export async function applyMigration009(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(class_members)');
  if (!columns.some((column) => column.name === 'server_id')) {
    await db.execAsync('ALTER TABLE class_members ADD COLUMN server_id TEXT');
  }
  await db.runAsync(
    `INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)`,
    MIGRATION_009_VERSION,
    '009_server_class_cache',
  );
}
