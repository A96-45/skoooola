# Unit Workspaces & Lecturer Courses – Backend Spec

## Supabase Queries / RPCs
- `fetchLecturerUnits()` / `fetchLecturerInvites()` / `respondToLecturerInvite(inviteId, accept)`
  - Lecturer joins one unit at a time across universities via explicit invitation acceptance (`unit_staff`).
- `fetchStudentUnitWorkspace(unitId)` / `fetchLecturerUnitById(unitId)`
  - Scoped to a single `unit_id`. Returns unit metadata, lessons, **Topics & Notes** (PDF files), `assignments`, `group_sets`, `assessments`, and `announcements`.
- **Topics & Notes (PDF Files)**
  - `addLecturerPdfResource(unitId, fileName, fileSize, fileUri, category)` – Uploads PDF/document to private Supabase Storage bucket, preserves original filename automatically (no manual naming), creates `resources` row, and notifies all active `unit_enrollments`.
  - `toggleTopicProgress` (Student private study state in `unit_topic_progress`).
- **Assignments, Auto-Grouping & University Submission Capsules**
  - `createAssignmentWithAutoGroups({ unitId, title, instructions, type, daysUntilDue, groupSize, taskDocNames })`
    - Creates `assignments` row with `instructions`.
    - When `type = 'group'`, automatically shuffles active `unit_enrollments` into groups of `groupSize` (e.g. 5), randomly distributes `taskDocNames` across groups, publishes `group_sets` + `groups` + `group_members`, and notifies students.
  - `fetchUnitSubmissionsByUniversity(unitId)` – Returns submissions grouped into capsules per university with assignment title, deadline countdown, and submission-time member snapshots.
  - `submitStudentAssignment(assignmentId, note)` – Creates immutable `submission_attempts` + `submission_attempt_members` snapshot.
  - `gradeAndReleaseSubmission(submissionId, grade, feedback, gradingMode)` – Lecturer awards a single mark for a group (or individual); for group submissions, fans out the released mark and feedback to every student in `submission_attempt_members` and notifies each student.
- **Groups Monitoring**
  - Lecturer views group membership, assigned task PDF, and submission status only (no lecturer participation in student group discussions).
- **Assessments**
  - `upsertLecturerAssessment(unitId, type, daysFromNow, venue, status)` – Sets `CAT 1`, `CAT 2`, `Exam` and notifies unit enrollments.

## Frontend Screens
- `app/student/unit/[unitId].tsx` (Horizontal top tabs: `Overview`, `Topics & Notes`, `Assignments`, `Groups`, `Assessments`)
- `app/lecturer/units/index.tsx` (`Your courses` across universities + pending invitations)
- `app/lecturer/units/[id].tsx` (Horizontal top tabs, default `Topics & Notes`: `Topics & Notes`, `Assignments`, `Groups`, `Assessments`, `Overview & Class`)
