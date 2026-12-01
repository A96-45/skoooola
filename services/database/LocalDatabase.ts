import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { applyMigration001, MIGRATION_001_VERSION } from './migrations/001_initial_schema';
import { applyMigration002, MIGRATION_002_VERSION } from './migrations/002_user_scoped_results';
import { applyMigration003, MIGRATION_003_VERSION } from './migrations/003_clear_local_test_data';
import { applyMigration004, MIGRATION_004_VERSION } from './migrations/004_account_scoped_memberships';
import { applyMigration005, MIGRATION_005_VERSION } from './migrations/005_group_scoped_workspaces';
import { applyMigration006, MIGRATION_006_VERSION } from './migrations/006_assignment_group_sets';
import { applyMigration007, MIGRATION_007_VERSION } from './migrations/007_resource_alerts';
import { IS_DEV_TESTING } from '../../config/env';

export type LocalRole = 'student' | 'lecturer';

export interface LocalUser {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: LocalRole;
  university_id?: string;
  universities?: { id: string; name: string; department?: string }[];
}

interface StoredUser extends LocalUser {
  password_hash: string;
  password_salt: string;
}

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const applied = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_001_VERSION
  );

  if (!applied) {
    await applyMigration001(db);
    await db.runAsync(
      `INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_001_VERSION,
      '001_initial_schema'
    );
  }

  const secondMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_002_VERSION
  );
  if (!secondMigration) {
    await applyMigration002(db);
    await db.runAsync(
      `INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)`,
      MIGRATION_002_VERSION,
      '002_user_scoped_results'
    );
  }

  const thirdMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_003_VERSION
  );
  if (!thirdMigration) {
    // One-time local QA reset requested by the user; the database file and schema stay intact.
    await applyMigration003(db);
  }

  const fourthMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_004_VERSION
  );
  if (!fourthMigration) {
    await applyMigration004(db);
  }

  const fifthMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_005_VERSION
  );
  if (!fifthMigration) {
    await applyMigration005(db);
  }

  const sixthMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_006_VERSION
  );
  if (!sixthMigration) {
    await applyMigration006(db);
  }

  const seventhMigration = await db.getFirstAsync<{ version: number }>(
    `SELECT version FROM schema_migrations WHERE version = ?`,
    MIGRATION_007_VERSION
  );
  if (!seventhMigration) {
    await applyMigration007(db);
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('skoooola.db').then(async (database) => {
      await runMigrations(database);
      if (__DEV__ && IS_DEV_TESTING) {
        await database.runAsync(
          `INSERT OR IGNORE INTO rep_grant_tokens (code) VALUES ('SKOLADEV2026'), ('REP2026')`
        );
      } else {
        await database.runAsync(
          `DELETE FROM rep_grant_tokens WHERE code IN (?, ?)`,
          'SKOLADEV2026',
          'REP2026'
        );
      }
      return database;
    });
  }
  return databasePromise;
}

async function hashPassword(password: string, salt: string) {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${password}`
  );
}

function asUser(row: StoredUser): LocalUser {
  return { id: row.id, uid: row.id, email: row.email, name: row.name, role: row.role };
}

export async function getLocalSession(): Promise<LocalUser | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<StoredUser>(`
    SELECT users.id, users.email, users.name, users.role,
           users.password_hash, users.password_salt
    FROM app_session JOIN users ON users.id = app_session.user_id
    WHERE app_session.id = 1
  `);
  return row ? asUser(row) : null;
}

export async function createLocalAccount(input: {
  name: string;
  email: string;
  password: string;
  role: LocalRole;
}): Promise<LocalUser> {
  const database = await getDatabase();
  const id = Crypto.randomUUID();
  const salt = Crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password, salt);
  await database.runAsync(
    `INSERT INTO users (id, email, name, role, password_hash, password_salt)
     VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    email,
    input.name.trim(),
    input.role,
    passwordHash,
    salt
  );
  await database.runAsync(
    'INSERT OR REPLACE INTO app_session (id, user_id) VALUES (1, ?)',
    id
  );
  return { id, uid: id, email, name: input.name.trim(), role: input.role };
}

export async function signInLocalAccount(
  emailInput: string,
  password: string,
  role: LocalRole
): Promise<LocalUser> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<StoredUser>(
    `SELECT id, email, name, role, password_hash, password_salt
     FROM users WHERE email = ?`,
    emailInput.trim().toLowerCase()
  );

  if (!row || row.role !== role) {
    throw new Error(`No ${role} account found with that email. Create an account first.`);
  }

  const passwordHash = await hashPassword(password, row.password_salt);
  if (passwordHash !== row.password_hash) {
    throw new Error('That password is incorrect. Please try again.');
  }

  await database.runAsync(
    'INSERT OR REPLACE INTO app_session (id, user_id) VALUES (1, ?)',
    row.id
  );
  return asUser(row);
}

export async function changeLocalPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
  const database = await getDatabase();
  const row = await database.getFirstAsync<StoredUser>(
    `SELECT users.id, users.email, users.name, users.role,
            users.password_hash, users.password_salt
     FROM app_session JOIN users ON users.id = app_session.user_id
     WHERE app_session.id = 1`
  );
  if (!row) throw new Error('Sign in before changing your password.');

  const currentHash = await hashPassword(currentPassword, row.password_salt);
  if (currentHash !== row.password_hash) throw new Error('Current password is incorrect.');

  const salt = Crypto.randomUUID();
  const passwordHash = await hashPassword(newPassword, salt);
  await database.runAsync(
    `UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?`,
    passwordHash,
    salt,
    row.id
  );
}

export async function clearLocalSession(): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM app_session');
}
