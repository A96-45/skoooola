import type * as SQLite from 'expo-sqlite';

export const MIGRATION_003_VERSION = 3;

export async function applyMigration003(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    const tables = [
      'app_session',
      'sync_outbox',
      'alerts',
      'submissions',
      'assignments',
      'assessments',
      'unit_resources',
      'unit_announcements',
      'topics',
      'lessons',
      'lesson_history',
      'unit_exclusions',
      'group_workspaces',
      'unit_group_sets',
      'lecturer_invites',
      'class_announcements',
      'units',
      'class_members',
      'classes',
      'rep_grant_tokens',
      'users',
    ];

    for (const table of tables) {
      await db.runAsync(`DELETE FROM ${table}`);
    }

    await db.runAsync(
      `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_003_VERSION,
      '003_clear_local_test_data'
    );
  });
}
