# Class & Units – Backend Spec (Student & Class Rep)

## Supabase RPCs / Endpoints
- `joinClassByCode(joinCode)` – Rate-limited atomic RPC. Validates active `classes.join_code`, inserts `class_members` for `auth.uid()`, and provisions active `unit_enrollments` for all active units in that class (no approval queue).
- `createClassWithRepCode(repCode, ...)` – Validates developer-issued `rep_grants` code, creates `classes` row, attaches class-scoped `rep_grants` to `auth.uid()`, and enrolls creator as active member.
- `addUnitWithScheduleAndInvite(classId, { code, title, day, startTime, endTime, venue, lecturerEmail })`
  - **One-step Rep RPC**: inserts `units` row, auto-enrolls all active `class_members` into `unit_enrollments`, inserts initial `timetable_slots` row, and creates `unit_lecturer_invites` row + lecturer notification in a single transaction.
- `rotateClassJoinCode(classId)` – Rep-only RPC; rotates `classes.join_code` without removing existing members.
- `toggleUnitExclusion(classId, memberId, unitId)` / `removeClassMember(classId, memberId)` – Rep-only audited roster actions.

## Data Models
- `classes` (`id`, `name`, `join_code`, `university`, `programme`, `year`, `semester`)
- `class_members` (`class_id`, `user_id`, `joined_at`, `status`)
- `rep_grants` (`class_id`, `user_id`, `status`) – class-scoped authority; never exposes other students' grades or private group submissions.
- `units` & `unit_enrollments`.

## Frontend Screens
- `app/student/units.tsx` (Single unified capsule: Class Title at top + Registered Units inside; `Manage Class` button shown only when `isRep` for that class)
- `components/student/ManageClassModal.tsx` (One-popup `Add Unit & Schedule` + Join Code + Members + Announcements)
