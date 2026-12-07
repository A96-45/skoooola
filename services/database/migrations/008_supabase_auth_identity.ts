import type * as SQLite from 'expo-sqlite';

export const MIGRATION_008_VERSION = 8;

export async function applyMigration008(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'
      CHECK (auth_provider IN ('local', 'supabase'));
    ALTER TABLE users ADD COLUMN supabase_user_id TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_user_id
      ON users(supabase_user_id) WHERE supabase_user_id IS NOT NULL;
  `);
}
