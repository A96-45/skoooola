import type * as SQLite from 'expo-sqlite';

export const MIGRATION_001_VERSION = 1;

/**
 * Normalized relational SQLite schema for Skola local-first persistence.
 * All academic entities use UUID/string IDs and include timestamps + sync metadata.
 */
export async function applyMigration001(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 1. Accounts & Local Sessions
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'lecturer')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE
    );

    -- 2. Classes, Memberships & Rep Activation
    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      join_code TEXT NOT NULL UNIQUE,
      university TEXT NOT NULL,
      programme TEXT NOT NULL,
      year TEXT NOT NULL,
      semester TEXT NOT NULL,
      rep_name TEXT NOT NULL,
      is_rep INTEGER NOT NULL DEFAULT 0,
      is_joined INTEGER NOT NULL DEFAULT 1,
      member_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS class_members (
      id TEXT PRIMARY KEY NOT NULL,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      reg_no TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'rep')),
      joined_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rep_grant_tokens (
      code TEXT PRIMARY KEY NOT NULL,
      consumed_by TEXT,
      consumed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS class_announcements (
      id TEXT PRIMARY KEY NOT NULL,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 3. Academic Structure (Units, Exclusions, Invites, Lessons, Topics, Resources)
    CREATE TABLE IF NOT EXISTS units (
      id TEXT PRIMARY KEY NOT NULL,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      lecturers_json TEXT NOT NULL DEFAULT '[]',
      invite_status TEXT NOT NULL DEFAULT 'unassigned' CHECK (invite_status IN ('accepted', 'pending', 'declined', 'unassigned')),
      invited_email TEXT,
      enrolled_count INTEGER NOT NULL DEFAULT 1,
      my_group_name TEXT,
      my_group_members_json TEXT NOT NULL DEFAULT '[]',
      my_group_task TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS unit_exclusions (
      member_id TEXT NOT NULL REFERENCES class_members(id) ON DELETE CASCADE,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      PRIMARY KEY (member_id, unit_id)
    );

    CREATE TABLE IF NOT EXISTS lecturer_invites (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      unit_code TEXT NOT NULL,
      unit_title TEXT NOT NULL,
      class_name TEXT NOT NULL,
      university TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      invited_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined'))
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      venue TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_confirmed' CHECK (status IN ('online', 'physical', 'no_class', 'not_confirmed')),
      online_link TEXT,
      status_note TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS lesson_history (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      unit_code TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      changed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS topics (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      progress TEXT NOT NULL DEFAULT 'not_started' CHECK (progress IN ('not_started', 'in_progress', 'completed')),
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS unit_resources (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      file_name TEXT,
      file_size TEXT,
      file_uri TEXT,
      category TEXT NOT NULL CHECK (category IN ('Slides', 'Notes', 'Past Paper')),
      year TEXT,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS unit_announcements (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- 4. Assignments, Submissions & Assessments
    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      unit_code TEXT NOT NULL,
      title TEXT NOT NULL,
      instructions TEXT,
      task_docs_json TEXT NOT NULL DEFAULT '[]',
      type TEXT NOT NULL CHECK (type IN ('individual', 'group')),
      due_date TEXT NOT NULL,
      submitted INTEGER NOT NULL DEFAULT 0,
      submission_note TEXT,
      submitted_files_json TEXT NOT NULL DEFAULT '[]',
      queued_offline INTEGER NOT NULL DEFAULT 0,
      grade TEXT,
      feedback TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY NOT NULL,
      assignment_id TEXT NOT NULL,
      assignment_title TEXT NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      university TEXT NOT NULL,
      student_or_group_name TEXT NOT NULL,
      is_group INTEGER NOT NULL DEFAULT 0,
      members_snapshot_json TEXT NOT NULL DEFAULT '[]',
      submitted_at TEXT NOT NULL,
      content_note TEXT NOT NULL,
      document_name TEXT,
      file_uri TEXT,
      grading_mode TEXT NOT NULL DEFAULT 'individual' CHECK (grading_mode IN ('shared', 'individual', 'shared_adjusted')),
      opened_by_lecturer INTEGER NOT NULL DEFAULT 0,
      grade TEXT,
      feedback TEXT,
      released INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      unit_code TEXT NOT NULL,
      unit_name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('CAT 1', 'CAT 2', 'Exam')),
      date TEXT,
      venue TEXT,
      status TEXT NOT NULL DEFAULT 'not_set' CHECK (status IN ('upcoming', 'completed', 'not_set'))
    );

    -- 5. Unit Group Sets & Single Shared Collaborative Document Workspace
    CREATE TABLE IF NOT EXISTS unit_group_sets (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1,
      groups_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS group_workspaces (
      unit_id TEXT PRIMARY KEY NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      leader_name TEXT NOT NULL,
      shared_draft TEXT NOT NULL DEFAULT '',
      files_json TEXT NOT NULL DEFAULT '[]',
      revisions_json TEXT NOT NULL DEFAULT '[]',
      submitted INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT,
      submitted_by TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 6. Communication & Alerts
    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY NOT NULL,
      unit_id TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL CHECK (type IN ('lesson_change', 'assignment', 'group', 'announcement', 'system'))
    );

    -- 7. Offline-First Sync Outbox
    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete', 'submit')),
      payload_json TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'failed')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_units_class_id ON units(class_id);
    CREATE INDEX IF NOT EXISTS idx_lessons_unit_id ON lessons(unit_id);
    CREATE INDEX IF NOT EXISTS idx_assignments_unit_id ON assignments(unit_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_unit_id ON submissions(unit_id);
    CREATE INDEX IF NOT EXISTS idx_alerts_read ON alerts(read);
    CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox(status);
  `);
}
