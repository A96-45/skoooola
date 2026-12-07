import type * as SQLite from 'expo-sqlite';

export const MIGRATION_010_VERSION = 10;

export async function applyMigration010(db: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(unit_resources)');
  await db.withTransactionAsync(async () => {
    if (!columns.some((column) => column.name === 'storage_path')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN storage_path TEXT');
    }
    if (!columns.some((column) => column.name === 'mime_type')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN mime_type TEXT');
    }
    if (!columns.some((column) => column.name === 'file_size_bytes')) {
      await db.execAsync('ALTER TABLE unit_resources ADD COLUMN file_size_bytes INTEGER');
    }
    await db.runAsync(
      `INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_010_VERSION,
      '010_resource_storage_metadata',
    );
  });
}
