import type * as SQLite from 'expo-sqlite';

export const MIGRATION_007_VERSION = 7;

export async function applyMigration007(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      CREATE TABLE alerts_replacement (
        id TEXT PRIMARY KEY NOT NULL,
        unit_id TEXT,
        recipient_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0,
        type TEXT NOT NULL CHECK (
          type IN ('lesson_change', 'assignment', 'group', 'announcement', 'assessment', 'resource', 'system')
        )
      );

      INSERT INTO alerts_replacement
        (id, unit_id, recipient_user_id, title, body, created_at, read, type)
      SELECT id, unit_id, recipient_user_id, title, body, created_at, read, type
      FROM alerts;

      DROP TABLE alerts;
      ALTER TABLE alerts_replacement RENAME TO alerts;

      CREATE INDEX idx_alerts_read ON alerts(read);
      CREATE INDEX idx_alerts_recipient_created ON alerts(recipient_user_id, created_at DESC);
    `);

    await db.runAsync(
      `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_007_VERSION,
      '007_resource_alerts'
    );
  });
}
