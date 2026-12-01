# Skola Supabase Postgres Database Design (v2.2)

## Core Tables & Relationships
- `profiles` (`id uuid PK`, `name`, `email`, `role` `student | lecturer`, `reg_no`)
- `classes` (`id uuid PK`, `name`, `join_code`, `university`, `programme`, `year`, `semester`, `created_at`)
- `class_members` (`id uuid PK`, `class_id FK`, `user_id FK`, `joined_at`, `status`)
- `rep_grants` (`id uuid PK`, `class_id FK`, `user_id FK`, `status`, `granted_by`) — class-scoped; never grants access to other students' grades or private group work.
- `units` (`id uuid PK`, `class_id FK`, `code`, `title`, `description`, `archived_at`)
- `unit_enrollments` (`id uuid PK`, `unit_id FK`, `class_id FK`, `user_id FK`, `status`, `excluded_by`, `excluded_reason`)
- `unit_lecturer_invites` (`id uuid PK`, `unit_id FK`, `lecturer_email`, `status`, `invited_by`, `created_at`)
- `unit_staff` (`id uuid PK`, `unit_id FK`, `user_id FK`, `status` `accepted | revoked`, `accepted_at`)
- `timetable_slots` (`id uuid PK`, `unit_id FK`, `day`, `start_time`, `end_time`, `venue`)
- `class_sessions` & `session_updates` (append-only status history: `online | physical | no_class | not_confirmed`, `venue`, `online_link`, `comment`, `expected_revision`)
- `resources` (`id uuid PK`, `unit_id FK`, `file_name`, `file_size`, `storage_path`, `category`, `uploaded_by`, `created_at`)
- `assignments` (`id uuid PK`, `unit_id FK`, `title`, `instructions`, `type` `individual | group`, `due_at`, `group_size`)
- `group_sets`, `groups`, `group_members`, `assignment_group_tasks`
- `submissions`, `submission_attempts`, `submission_attempt_members` (immutable snapshot at submission time), `grading_events` (append-only grade + feedback; group marks fan out to each member in snapshot)
- `assessments` (`id uuid PK`, `unit_id FK`, `type` `CAT 1 | CAT 2 | Exam`, `scheduled_at`, `venue`, `status`)
- `notifications` (`id uuid PK`, `recipient_id FK`, `unit_id FK`, `type`, `title`, `body`, `dedup_key`, `read_at`, `created_at`)

## Security Rules (RLS)
- University names are descriptive labels only — never authorization boundaries.
- `rep_grant_tokens`: `id`, `code` (unique), `consumed_by`, `consumed_at`, `expires_at` (single-use anti-fraud Rep activation tokens)
- All student/rep/lecturer access is enforced via `class_members`, `unit_enrollments`, `rep_grants`, `rep_grant_tokens`, `unit_staff`, and `submission_attempt_members`.
