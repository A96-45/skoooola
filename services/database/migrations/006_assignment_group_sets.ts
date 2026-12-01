import type * as SQLite from 'expo-sqlite';

export const MIGRATION_006_VERSION = 6;

export async function applyMigration006(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      ALTER TABLE unit_group_sets
        ADD COLUMN assignment_id TEXT REFERENCES assignments(id) ON DELETE CASCADE;
      CREATE INDEX idx_unit_group_sets_assignment
        ON unit_group_sets(assignment_id, unit_id);
    `);

    await db.runAsync(
      `INSERT INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_006_VERSION,
      '006_assignment_group_sets'
    );
  });
}
