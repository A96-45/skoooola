import type * as SQLite from 'expo-sqlite';

export const MIGRATION_004_VERSION = 4;

export async function applyMigration004(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      ALTER TABLE class_members
        ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
      CREATE UNIQUE INDEX idx_class_members_user
        ON class_members(class_id, user_id) WHERE user_id IS NOT NULL;

      CREATE TABLE unit_enrollments (
        id TEXT PRIMARY KEY NOT NULL,
        unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL REFERENCES class_members(id) ON DELETE CASCADE,
        enrolled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(unit_id, member_id)
      );
      CREATE INDEX idx_unit_enrollments_member ON unit_enrollments(member_id, unit_id);

      ALTER TABLE lecturer_invites
        ADD COLUMN lecturer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
      CREATE INDEX idx_lecturer_invites_user_status
        ON lecturer_invites(lecturer_user_id, status, invited_at DESC);

      ALTER TABLE submissions
        ADD COLUMN submitter_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE submissions
        ADD COLUMN members_snapshot_user_ids_json TEXT NOT NULL DEFAULT '[]';
      CREATE INDEX idx_submissions_submitter
        ON submissions(submitter_user_id, submitted_at DESC);

      CREATE TABLE rep_handover_tokens (
        code TEXT PRIMARY KEY NOT NULL,
        class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        issued_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        consumed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        consumed_at TEXT,
        issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await db.runAsync(
      `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_004_VERSION,
      '004_account_scoped_memberships'
    );
  });
}
