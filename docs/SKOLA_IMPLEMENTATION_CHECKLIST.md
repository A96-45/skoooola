# Skola implementation checklist

Baseline against `SKOLA_PRODUCT_SPECIFICATION_v2.2.md`, reviewed 6 December 2026.

This is a code-review baseline, not a claim of acceptance-test completion. A screen or local record alone does not establish that a workflow, server policy, storage path, offline behavior, or cross-device flow works. No feature is marked **Complete** until its relevant acceptance criteria have been exercised.

## Feature status

| Product area | Status | Current evidence / remaining proof | Phase |
|---|---|---|---|
| Student and lecturer authentication; scoped rep grants | Partial | Auth services, routes, local session, and Supabase auth migrations exist. Verify onboarding end to end, atomic code redemption, role boundaries, recovery, and multi-university lecturer identity. | 1, 4, 5 |
| Class creation, join codes, direct join, membership lifecycle | Partial | Server-authoritative enrollment now backfills existing class/unit announcements, resources, assignments, and assessment notices for late joiners; client waits for notification catch-up before reporting success. Topics and assessment schedules now have server tables and sync paths. Migrations `20261207011228_class_join_catchup_history.sql` and `20261207011453_suppress_historical_catchup_push.sql` are applied to the linked production project. Still verify legacy content migration, current/historical content visibility, unit exclusions, code limits, and membership lifecycle with separate accounts. | 4, 5 |
| Unit enrollment, rosters, topics, lessons, assessments | Partial | Local repositories and unit/class screens exist. Lecturer workspace roster now uses that unit's enrollments. A forward migration backfills active class members into existing units while preserving active exclusions. Apply it and verify ordinary student visibility, unit-scoped permissions, publication/progress, schedule history/conflict handling, and server synchronization. | 4, 5 |
| Lecturer Home, Courses, Planner, unit navigation and performance | Partial | Cache-first functions and lecturer workspace code exist. Cached lecturer data is now filtered against current server assignments; class roster cache reads are scoped to those units. Home summary database reads run concurrently. Compare cold/cached opening and navigation against student flows with measurements. | 1, 5 |
| Assignments, file attachments, submissions, resubmissions and grading | Partial | A forward migration now persists published assignments and group allocation, accepts server-timed idempotent attempts, validates enrollment/deadlines/file references, stores files privately, protects attempt rows from client updates, and records append-only grade revisions. Lecturer setup now supports attempt caps and late grace periods. Student submit status and retry UX stays inside the modal; lecturers can inspect revision history and flagged late/offline receipts. Migration `20261207010000_assignment_submission_workflow.sql` was applied to the linked production project by the user on 7 December 2026; its migration history entry was repaired without rerunning SQL. Local migration 014 and account-based upload/download, retries, late-window behavior, group membership, grading privacy, and second-device history still need exercise. Group grading is currently shared-only. | 2, 4, 5 |
| Learning resources and document viewing | Partial | Private unit resource bucket/table, unit-scoped Storage/RLS policies, upload validation, local metadata sync, app-private student downloads, and Android external document opening are implemented. Apply the Supabase migration and verify upload/access, offline availability, and Android resolver behavior; archive/delete UI and measured transfer progress remain. | 2, 5 |
| Groups, group tasks, membership snapshots and privacy | Partial | Group-set/workspace repositories and schema exist. Verify balanced allocation, preview/manual mapping, multiple sets, immutable membership snapshots, private files/results, grading modes, and RLS/Storage denials. | 4, 5 |
| Alerts, notifications, Realtime, preferences and reminders | Partial | Durable per-user Supabase notifications sync into SQLite; lesson confirmations include status details, refresh student timetables, and show a short in-app toast while a student is active. Unit announcements, resource uploads, assignment publication, and lecturer invites also create actionable records. Verify with multiple accounts/devices; OS push tokens, preferences, scheduled reminders, and delivery failures remain. | 3, 5 |
| Lecturer directory and invitations | Partial | Invitation repository/UI exists; accepted unit lecturers resolve to profile names through a scoped RPC. Verify pending/accept/decline/expiry/revocation, verified-email claim, and unit-only authorization. | 3, 5 |
| Planner personal/shared event persistence | Partial | Planner combines local lessons, assignments, and assessments. Handoff identifies custom events held in screen state. Implement correctly scoped persistent events and verify restart, re-login, and second-device behavior. | 3, 5 |
| Local-first cache, sync, outbox and revocation cleanup | Partial | SQLite, migrations, Supabase sync service, and outbox exist. Verify incremental/deleted-row sync, transactions, pending-operation safety, deduplication, account cleanup, and that cached data cannot authorize after server revocation. | 1, 5 |
| RLS, Storage policies, audit and administrative boundaries | Not verified | Supabase migrations exist for auth/class/rep foundations; no account-based acceptance run or complete table/bucket policy audit has been established in this review. | 2–5 |
| Loading, empty, error, offline, accessibility and destructive confirmations | Partial | Components and some error paths exist; consistency and screen-reader/touch-target behavior have not been audited across the app. | 1–5 |
| Explicit exclusions (timetable import/export/OCR) | Not verified | Search product implementation and backend requirements during Phase 5 to ensure no excluded pipeline is present. | 5 |

## Phased delivery

### Phase 1 — Lecturer performance and reliability (active)

- [x] Read the full product specification and establish this baseline.
- [x] Trace the highlighted lecturer alerts, unit workspace, and planner changes.
- [x] Export the cached lecturer alert and workspace APIs through the API facade.
- [x] Make an empty cached lecturer alert result render immediately while refresh runs.
- [x] Give a unit with no usable cache a clear failure state and retry action.
- [x] Avoid two sequential lecturer permission checks on each unit workspace load; current server access is checked before the local workspace is shown.
- [x] Validate cached lecturer unit access against active server assignments and filter cached course data/rosters to those units.
- [x] Run independent Lecturer Home summary reads concurrently and avoid a second invitation request when the first request failed.
- [x] Recheck unit access on each focus and clear the private workspace if access cannot be confirmed.
- [x] Limit the lecturer workspace roster query to unit-enrolled students.
- [ ] Audit lecturer auth/startup, Home, Courses, Planner, unit sections, roster, assignments, submissions, documents, grading, alerts, and navigation.
- [ ] Trace and remove duplicate requests and repeated unit/roster loads where safe.
- [ ] Compare lecturer vs student cold and cached unit opens, assignments, and navigation under the same conditions.
- [ ] Complete global sync foundation and account/revocation cache cleanup.

### Phase 2 — Documents and assignments

- [x] Implement private unit resource upload, metadata sync, and short-lived signed-link opening; runtime validation and resource lifecycle controls remain.
- [x] Cache synced student resources in app-private storage in the background and open cached Android documents with the system app resolver.
- [x] Add lecturer document attachments to both individual and group assignments; store attachments as private unit resources and expose file rows/open actions to students.
- [x] Limit student unit workspace hydration to the selected unit and load independent local unit queries concurrently after checking current enrollment.
- [ ] Private assignment instruction/task-file uploads with validation and upload status.
- [x] Lecturer assignment task documents use the private, validated unit-resource upload path with upload status; apply its existing Storage migration and verify with accounts.
- [x] Cross-device submission file references and short-lived authorized download URLs in code; server migration and account-based proof remain.
- [x] Individual/group attempt records, idempotency, server deadline checks, configured attempt caps, submission receipts, and flagged offline delivery in code; account-based proof remains.
- [x] Lecturer grade release, append-only grade revisions, and student released-result sync in code; real-device review/history proof remains.

### Phase 3 — Communication and scheduling

- [ ] Real lecturer directory/invitation lifecycle.
- [ ] Persistent personal/shared Planner events with correct permissions.
- [ ] Durable targeted alerts, controlled Realtime, push delivery, preferences, and reminders.

### Phase 4 — Academic workflows

- [ ] Complete class/unit membership lifecycle, group allocation/task mapping, grading modes, audit history, and confirmation experiences.
- [ ] Preserve representative privacy and ordinary student access to only their own eligible group work.

### Phase 5 — Quality assurance

- [ ] Exercise acceptance criteria using student, rep, and lecturer accounts.
- [ ] Test RLS and Storage allowed/denied paths, revocation, offline/reconnect, and multiple devices.
- [ ] Run automated checks and resolve relevant failures.
- [ ] Record measured performance comparisons and real-device results separately from code review and automated tests.

## This turn's scope and verification

The assignment workflow slice adds server-persisted assignments and group allocations, attempt limits, configurable late grace periods, idempotent receipt RPCs, private attempt-file policies, offline retry/error feedback, protected grade release, and append-only grade revision history. The submit modal now keeps receipts and pending status in-app. The user applied `supabase/migrations/20261207010000_assignment_submission_workflow.sql` to the linked production project; migration history was then repaired with Supabase CLI without rerunning SQL. Local migration 014 applies on startup. The SQL grants no direct client write access to submission or grade-history rows; Supabase Storage access remains policy-controlled as documented in the [Storage access control guide](https://supabase.com/docs/guides/storage/security/access-control). RLS and signed URL creation rely on the authenticated user's access policy, as described in the [private bucket guide](https://supabase.com/docs/guides/storage/buckets/fundamentals). Group grading is shared-only in this slice. No OTA update or build was published. Automated checks and multi-account/device acceptance have not been run; this feature remains unverified at runtime.

The class-join catch-up slice adds server-side historical notice backfill on membership/unit enrollment and waits for activity sync before join succeeds. It also moves unit topics and assessment schedules into unit-scoped server tables so a new device can hydrate them. Private submissions and grade notices are deliberately excluded from historical backfill. Migrations `20261207011228_class_join_catchup_history.sql` and `20261207011453_suppress_historical_catchup_push.sql` were applied to the linked production project. Existing lecturer-only topics/assessment dates stored solely in an old device's SQLite database are bridged to the server when an authorized lecturer next opens the app; a new member/device can then download them.
