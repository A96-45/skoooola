import type * as SQLite from 'expo-sqlite';

export const MIGRATION_005_VERSION = 5;

export async function applyMigration005(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE group_workspaces_scoped (
        group_id TEXT PRIMARY KEY NOT NULL,
        unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
        leader_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        leader_name TEXT NOT NULL,
        shared_draft TEXT NOT NULL DEFAULT '',
        files_json TEXT NOT NULL DEFAULT '[]',
        revisions_json TEXT NOT NULL DEFAULT '[]',
        submitted INTEGER NOT NULL DEFAULT 0,
        submitted_at TEXT,
        submitted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX idx_group_workspaces_scoped_unit ON group_workspaces_scoped(unit_id);
    `);

    await db.runAsync(
      `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_005_VERSION,
      '005_group_scoped_workspaces'
    );
  });
}
