import type * as SQLite from 'expo-sqlite';

export const MIGRATION_002_VERSION = 2;

export async function applyMigration002(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    ALTER TABLE classes ADD COLUMN rep_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE alerts ADD COLUMN recipient_user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
    CREATE INDEX IF NOT EXISTS idx_alerts_recipient_created
      ON alerts(recipient_user_id, created_at DESC);
    UPDATE alerts
    SET title = 'A result was released',
        body = 'A new result is available in Results & Grades.'
    WHERE lower(title) LIKE 'grade released:%';
  `);
}
