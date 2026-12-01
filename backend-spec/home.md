# Home Screen – Backend Spec (Student & Lecturer)

## Supabase Queries / RPCs
- `fetchHomeSummary()` (Student)
  - Reads `class_sessions` joined with `unit_enrollments` (active) and latest `session_updates` (`online`, `physical`, `no_class`, `not_confirmed`, `status_note`, `online_link`) for today's lessons.
  - Reads open `assignments` for enrolled units ordered soonest-first.
  - Reads `assessments` (`CAT 1`, `CAT 2`, `Exam`) for enrolled units.
  - Reads unread `notifications` count for `auth.uid()`.
- `fetchLecturerHomeSummary()` (Lecturer)
  - Reads `class_sessions` for units where lecturer has an `accepted` row in `unit_staff` across all universities.
  - Reads pending `unit_lecturer_invites` count, submissions awaiting grading, and upcoming deadlines.
- `updateLessonStatusByLecturer(unitId, lessonId, status, venue?, statusNote?)` (Lecturer Confirm Class)
  - Appends a new `session_updates` row with optimistic concurrency (`expected_revision`) and inserts `notifications` for active `unit_enrollments`.

## Data Models
- `timetable_slots` & `class_sessions` – recurring and materialized lesson records per `unit_id`.
- `session_updates` – append-only status updates (`online`, `physical`, `no_class`, `not_confirmed`, `venue`, `online_link`, `comment`).
- `assignments`, `assessments`, `notifications`.

## Supabase RLS Policies
- Students read lessons/assignments/assessments only where an active `unit_enrollments` row exists for `(unit_id, auth.uid())`.
- Lecturers read/update lessons only where `unit_staff.status = 'accepted'` for `(unit_id, auth.uid())`.

## Frontend Screens
- `app/student/dashboard.tsx` (clickable capsules → `/student/unit/[unitId]` and `/student/alerts`)
- `app/lecturer/dashboard.tsx` (clickable lessons → `/lecturer/confirm-class`)
- `app/lecturer/confirm-class.tsx` (`Online` / `Physical` / `No class` confirmation flow)
