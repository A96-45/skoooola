# SKOLA
## University Academic Coordination App
### Complete Product Specification — Version 2.2

**Status:** Revised product and technical specification  
**Date:** 29 November 2026  
**Platforms:** Android and iOS (Expo / React Native), Supabase backend  
**Account types:** Student and Lecturer  
**Class-scoped capability:** Class Representative  
**Back-office role:** Platform Developer / Administrator

> **Source of truth for project work:** This file is the canonical, searchable project specification. Read it before making product, database, authorization, workflow, or roadmap changes. Any formatted copy is secondary and must be kept synchronized with this Markdown.

## What changed in Version 2.2

Version 2.2 keeps the established Skola experience and completes its class → unit → student/lecturer participation model, unit workspaces, group coursework lifecycle, and related permissions and history.

| Area | Version 2.2 decision |
|---|---|
| Account and rep role | Signup account types are Student and Lecturer. A rep is a student with a separate, class-scoped grant; rep powers never replace ordinary student access. |
| Lecturer identity | One lecturer profile works across universities. Accepted unit assignments, not university ownership, grant access. |
| Class and units | A class contains many units. Class membership automatically creates active enrollment in each applicable unit; unit rosters use explicit `unit_enrollments`. |
| Student class joining | A valid class code immediately enrolls the student in the class and its active units. No rep approval queue or manual per-unit enrollment is required. |
| Unit workspaces | Every unit has its own roster, lessons, topics, materials, assignments, assessments, groups, submissions, and progress. |
| Manage Class | The rep manages the parent class. An accepted lecturer manages only assigned units; both can edit permitted lesson details with conflict detection and history. |
| Groups and grading | Unit-scoped group sets support same/different tasks, private group submissions, shared/individual grading modes, and immutable submission-time membership snapshots. |
| Timetable | Lessons are entered and maintained in Skola. No timetable import, OCR, registrar import, timetable export, or file-processing pipeline is planned. |
| Security | RLS checks class membership, unit enrollment, class-scoped rep authority, accepted unit assignment, group/task membership, and submission ownership. A rep's own group work is available only through ordinary student membership; rep authority grants no access to other groups' private work. University labels never authorize access. |

### Contents

1. Vision and Overview
2. Roles, Codes and Permissions
3. Signup and Onboarding
4. App Structure and Navigation
5. The Student Experience
6. The Class Representative Experience
7. The Lecturer Experience
8. Group System and Automatic Work Distribution
9. The Class Status Engine
10. Assessments: CAT 1, CAT 2 and Exams
11. Notifications and Reminders
12. Backend and Database Design
13. Security, Privacy and Data Isolation
14. Accessibility, Offline and Interface Standards
15. Edge Cases and How Skola Handles Them
16. Day-in-the-Life Walkthroughs
17. Roadmap: MVP and Later Phases
18. Acceptance Criteria and Risks
19. Assumptions and Recommended Additions
20. Sources

## 1. Vision and Overview

Skola is a mobile-first academic coordination app for university students, class representatives, and lecturers. It replaces scattered messages, paper notices, and word of mouth with one shared place for class schedules, status updates, deadlines, assessment dates, resources, and group work.

### 1.1 The problem on campus

- Students may travel to a class that was moved online or cancelled without being told.
- Lecturers manually send different tasks to different groups and chase submissions.
- CAT and examination dates announced verbally are easily missed.
- Assignment deadlines and submission status are difficult to track at a glance.
- Class representatives carry too much of the communication and coordination burden.

### 1.2 What Skola does

The class representative creates a class, adds its units, and manually enters lesson details. Students join immediately with a valid class code. A lecturer invited to a unit accepts once and then sees that unit under their existing lecturer account—even if the lecturer teaches at several universities. The lecturer can update lesson details for assigned units, confirm whether a lesson is online, physical, or not taking place, publish unit information, manage unit assignments, and monitor group work. Reps coordinate class membership and class-wide information without gaining access to other students' private academic work.

### 1.3 Design principles

| Principle | What it means in practice |
|---|---|
| One source of truth | Timetable entries, lesson status, assessments, assignments, and memberships are stored once and read by all relevant screens. |
| Low-friction participation | A valid class code enrolls a student immediately; no rep approval queue. |
| Right-sized permissions | Class-wide actions belong to the rep; lecturer actions are limited to accepted units; student actions stay personal. |
| University as context | A university name can identify a class or unit, but never substitutes for class membership or unit assignment. |
| Automatic where helpful | Group allocation, reminders, roster status, and notifications are generated by the system. |
| Calm and compact | Dashboards surface what matters today; details are one tap away. |
| Secure by default | RLS and server-side functions enforce permissions even if the mobile client is modified. |
| Preserve academic history | Changes to schedules, assignments, submissions, and membership are auditable and do not silently erase records. |

### 1.4 Technology at a glance

| Layer | Choice | Purpose |
|---|---|---|
| Mobile app | Expo (React Native) with Expo Router | One iOS and Android application with notification deep links. |
| On-device data | SQLite | Cache authorized data, retain local drafts, and queue eligible offline submissions; Supabase remains authoritative for shared records. |
| Authentication and database | Supabase Auth and Postgres | Identity, relational data, server-side functions, and row-level security. |
| File storage | Private Supabase Storage buckets | Protected resources, assignment materials, and submissions. |
| Live updates | Supabase Realtime on selected tables | Timely refresh of lesson status, notifications, groups, and submissions. |
| Push notifications | Expo Notifications with Firebase Cloud Messaging (FCM) | Deliver server-generated alerts to registered devices; configure APNs for iOS delivery through FCM. |
| Scheduled jobs | `pg_cron` / `pg_net` and protected Edge Functions | Generate sessions and send idempotent reminders. |

## 2. Roles, Codes and Permissions

Skola has two in-app account types—Student and Lecturer—and a restricted back-office administrator role. A class representative is not a third account type: a rep is a student with additional authority for one or more explicitly granted classes. Each grant and the corresponding rep membership are class-scoped. A lecturer does not create a separate account per university and does not become a rep merely by teaching a unit.

### 2.1 The roles

**Student.** Joins a class with a valid class code; views the class timetable, units, announcements, learning resources, groups, assignments, assessments, and alerts; submits their own work or eligible group work. A student cannot manage class membership, schedules, or staff content.

**Class Representative (rep).** A student who retains all ordinary student features. For each class where the student has an active rep grant, they can manage class details, units, lesson schedules, class membership, class codes, lecturer invitations, class-wide announcements, and unit group allocation. Rep authority does not grant access to other groups' private work or other students' grades and feedback. As a student, a rep may access their own eligible individual work and, when included in the submission-time snapshot, their own group's tasks, submission, and released result.

**Lecturer.** Uses one account across all institutions. Accepted invitations establish access to specific units. For each accepted unit, a lecturer can view its enrolled-student roster, manage that unit's schedule and academic content, set assessments, publish and grade assignments, create groups, and monitor group submissions. A lecturer does not thereby gain class-wide control, student membership, rep authority, or access to other units.

**Platform Developer / Administrator.** Uses protected back-office tooling to issue or revoke activation codes, manage university labels and semester context, and review audit events. No service-role key or administrative secret is shipped in the app.

### 2.2 The four kinds of codes and invitations

| Mechanism | Issuer | Purpose | Security and lifecycle |
|---|---|---|---|
| Lecturer activation code | Developer | Verifies eligibility to create a lecturer profile; grants no unit access and is not tied to a university. | Hashed at rest, optionally email-bound, expiring, revocable, and single-use by default. |
| Class Rep activation code | Developer | Adds class-representative capability to a student account under an explicit class-creation grant. It is not a separate signup role. | Hashed, expiring, revocable, and redeemed atomically. Any class-creation limit is explicitly configured by the developer; the system does not impose a one-class-per-rep limit. |
| Rep handover code | Developer | Transfers rep authority to a student for one identified existing class. | Hashed, expiring, class-bound, revocable, redeemed atomically; does not create a new class or change lecturer/student account type. |
| Class join code | Skola, for the rep to share | Immediately enrolls an authenticated student in the identified class. | High entropy; case-insensitive; can be rotated, revoked, or expired; attempts are rate-limited. |
| Unit lecturer invitation | Rep, for a specific unit and lecturer email | Allows the matching lecturer to review and accept teaching responsibility for that unit. | Expires or can be revoked; acceptance is explicit and recorded. It can be accepted by the same lecturer account regardless of university. |

An activation code verifies account eligibility; it does not replace class membership or an accepted unit invitation. Invitations can be issued before the lecturer registers and are associated with the verified email until claimed. An invitation is not accepted automatically on signup.

### 2.3 Class Rep versus Lecturer

| Capability | Class rep | Accepted lecturer |
|---|---|---|
| Student dashboard and own submissions | Yes | Lecturer dashboard; no student membership implied |
| Create class / manage class identity | Yes, for the class covered by the rep grant | No |
| Add or edit units | Yes, in their class | No |
| Create and edit lessons | Yes, for their class | Yes, only for the assigned unit |
| Rotate class join code | Yes | No |
| Add or remove class members | Yes | No |
| Invite lecturers | Yes, for units in their class | No |
| Create unit group sets | Yes | Yes, for an accepted unit |
| View group membership and progress | Yes, for coordination; no private work | Yes, for assigned unit |
| Read private submission contents, feedback, or grades | Own eligible work/group only; no other groups or students' grades | Yes, for assigned unit |
| Create unit announcements and resources | No | Yes, for assigned unit |
| Create assignments and set CAT / exam dates | No | Yes, for assigned unit |
| Class-wide announcements | Yes | No |

### 2.4 Permission matrix

Every action also requires the relevant active membership or accepted unit assignment. University labels do not grant any permission.

| Action | Student | Rep | Accepted lecturer |
|---|---:|---:|---:|
| Read own class timetable and published class/unit content | Own class | Own class | Assigned unit(s) |
| Join by a valid class code | Yes | As a student if eligible | No |
| Create / edit class, units, class code | No | Own class | No |
| Add / remove class members | No | Own class | No |
| Add / edit a lesson | No | Any unit in own class | Assigned unit only |
| Create/edit/publish topics and unit learning materials | No | No | Assigned unit only |
| Enroll or exclude a student from a unit | No | Own class, audited | No |
| Read roster names for coordination | Enrolled unit peers as allowed | Own class | Enrolled students in assigned unit |
| Create a group set | No | Any unit in own class | Assigned unit |
| Assign same/different tasks to groups | No | No | Assigned unit only |
| Read group membership and allocation status | Own group | Own class, coordination metadata | Assigned unit |
| Read private submission files, text, grading, or feedback | Own work / own group if eligible | Same as student; no other groups or students' private results | Assigned unit |
| Publish unit announcement / resource | No | No | Assigned unit |
| Publish class-wide announcement | No | Own class | No |
| Create assignment / grade submissions | No | No | Assigned unit |
| View/edit a grade | Own released result only | Own released result only; no other students' results | Assigned unit |
| Read or write lecturer access code / audit log | No | No | No |

## 3. Signup and Onboarding

### 3.1 Welcome and account type

The first-run screen offers **Student** and **Lecturer** account types. Student signup requires email and password. Lecturer signup also requires a developer-issued Lecturer activation code. A student who is or will be a rep signs up as a Student and redeems a separate Class Rep activation code during onboarding or later from Profile. The rep code changes no account type. A server function validates and redeems all codes; a client selection never grants a role.

### 3.2 Student signup and immediate class joining

1. The student creates an account, verifies email, and lands on an empty but guided dashboard.
2. The student opens the **Class** tab and enters the code shared by the rep.
3. Skola validates the code, checks rate limits and whether the code is active, then enrolls the student in the class in one transaction.
4. The student's class home, units, schedule, and published information become available immediately. No approval request, pending queue, or rep action is part of ordinary joining.

Codes are normalized for case and whitespace. Invalid, expired, revoked, and unknown codes receive the same non-enumerating error. Repeated failures are rate-limited per account (initial default: five failures, then a 15-minute cooldown). A class code can be rotated or revoked without removing existing members. Whether students may hold multiple active class memberships remains an explicit product decision (Section 19); do not enforce a one-class limit until confirmed.

### 3.3 Student rep grant, class creation, and handover

A student validates and redeems a Class Rep activation code through a server function. The code creates a rep grant with an explicit scope and any configured class-creation limit. The database does not assume that one student can create only one class. Creating a class consumes only the applicable configured creation allowance, records its university label and semester context, generates a join code, and adds the student as an active class member with rep authority for that class. Rep privileges remain attached to specific classes, not globally to the student profile.

Transferring an existing class is a separate workflow: a class-bound handover code is redeemed atomically, the incoming student becomes the class rep, and the outgoing rep loses authority for that class. This operation does not create a class or change either user's account type. Only one active rep is permitted per class.

### 3.4 Lecturer signup and unit invitations

A lecturer validates a Lecturer activation code and creates one lecturer profile. The profile is not bound to a university, university domain, or lecturer-owned workspace. The lecturer may have accepted assignments to units with different university labels.

An invitation identifies a unit and a lecturer email. The lecturer signs in or registers with that email, reviews the class and unit context, and accepts or declines. Accepting creates an active unit assignment in a transaction. The lecturer's Courses list then shows the unit under the same account as all other accepted units. Revocation or reassignment immediately removes access to that unit; historical authored content remains attributed to its original author or an anonymized account.

### 3.5 Account security and recovery

Email confirmation, password reset, and secure session persistence use Supabase Auth. Only the publishable key is present in the mobile client. Role grants, code redemption, and assignment acceptance are server-controlled. Profile fields such as name and registration number can be completed progressively.

## 4. App Structure and Navigation

| Tab | Student / Rep | Lecturer |
|---|---|---|
| Home | Today's classes, assignment timers, assessment timers | Today's assigned lessons, actions, grading and deadline summaries |
| Class | Join code or class home, schedule, enrolled units, groups; reps also see **Manage Class** | — |
| Courses | — | Units across all university contexts, grouped by class label; each opens its Unit Workspace |
| Alerts | Notifications and unread badge | Notifications and unread badge, including invitations |
| Profile | Personal details, preferences, sign out | Personal details and preferences; one account, no university account switcher |

The rep's navigation remains student-oriented; **Manage Class** appears on their Class tab. A lecturer's assigned units from every university are visible in one Courses experience, and each unit's own menu opens unit-scoped **Manage Class**. Notification taps deep-link to the authorized destination, with server-side access still enforced.

## 5. The Student Experience

### 5.1 Student dashboard

The dashboard answers: what is happening today, what is due, and when are assessments?

| Order | Section | Behaviour |
|---|---|---|
| Header | Greeting, date, class label, alerts badge | Orientation and unread count |
| 1 | Today's Classes | Only today's lessons with status, time, venue, and unit |
| 2 | Assignments | Published open work, soonest deadline first |
| 3 | Assessments | CAT 1, CAT 2, and exam dates when set |

Lesson tags are **ONLINE**, **PHYSICAL**, **NO CLASS**, and **NOT CONFIRMED**. Each uses text and an icon as well as color. The schedule and any status correction show the current authoritative record and its history. Empty, loading, and offline states explain what to do next.

Assignment timers use green (>72 hours), orange (24–72 hours), and red (<24 hours / overdue); submitted work becomes a completion indicator. Assessment timers use green (>14 days), orange (4–14 days), and red (3 days or less). Thresholds are configuration, and labels never rely on color alone.

### 5.2 Class tab

Before joining, the tab contains a single code field, paste action, and **Join** button. On success it becomes the student's class home: class and university labels, programme/year/semester, rep and member count, manually maintained schedule, active units, personal group allocations, and class-wide announcements.

The class is the parent academic group. The unit is the workspace where students and lecturers participate in teaching and assessment. A successful class join automatically enrolls the student into all active units by default. The student sees the units immediately; there is no separate per-unit approval or join step.

### 5.3 Unit workspace

Opening a unit from the class home, a notification, or a deadline opens that unit's own workspace. Its roster and academic records are scoped to that unit, not implicitly to every student or activity in the parent class.

| Tab | Student view |
|---|---|
| Overview | Unit code/name, assigned lecturers, unit-enrollment status, upcoming lessons, deadlines, and assessment dates |
| Roster | Names of students actively enrolled in this unit, subject to roster-privacy rules |
| Topics | Published learning sections in lecturer-defined order, with attached materials and progress |
| Notes and Resources | Unit notes, slides, links, and files, filterable or grouped by topic |
| Announcements | Unit announcements and replies |
| Past Papers | Papers grouped by year, assessment type, and optional topic |
| Assignments | Not started, in progress, submitted, awaiting grading, graded/completed, overdue or missed |
| Groups | This unit's group sets, current group membership, assigned task, and submission state |
| Assessments | CAT 1, CAT 2, and exam information for this unit |

No unit workspace mixes the assignments, groups, roster, or private content of another unit.

### 5.4 Topics and learning progress

Lecturers create, edit, order, publish, and archive topics within a unit. A topic can have a title, description, position, publication state, and optional materials, notes, or related assignments. Draft topics are visible only to authorized unit staff; students see published topics and content. Students can organize their study by topic and optionally mark a topic as not started, in progress, or completed. Topic progress is private to the student and visible to the assigned lecturer only where enabled; rep authority never exposes another student's private study progress, while the rep can still view and update their own as a student.

The assignment tracker separates current work from academic history:

| Student-facing state | Meaning |
|---|---|
| Not started | Published work has no saved or submitted attempt. |
| In progress | A draft is saved or the student has started work without submitting. |
| Submitted | A current attempt has been received by the server. |
| Awaiting grading | Submission is received and not yet graded/released. |
| Graded / completed | A grade or completion state has been released, or an ungraded completion is recorded. |
| Overdue / missed | Deadline passed without an accepted submission; late rules remain visible. |

Submitted, graded, and completed work remains accessible from the unit's completed-work history after the deadline and after a group set is retired.

### 5.5 Submitting work

Students attach a file, photo, or typed answer and submit. Individual assignments create one submission container per enrolled student; group assignments create one container per assigned group. The lecturer sets the permitted submitter (any active group member or group leader only), maximum attempts/resubmission policy, and late cutoff. The UI shows those rules before submission. Each accepted submission creates an immutable attempt with a server receipt, timestamp, submitter identity, files, and (for group work) a snapshot of eligible group members at that attempt. The default maximum is one attempt; the lecturer may explicitly allow additional attempts and set the cap/cutoff. A later attempt never overwrites an earlier one. Offline attempts are queued with an idempotency key and client-attempt time; the server validates receipt and policy, and flags offline delivery for lecturer review rather than silently trusting the device clock.

### 5.6 Alerts and profile

Alerts include lesson changes, announcements, assignments, group allocations, assessments, resources, and system events. Profile provides identity details, notification preferences, quiet hours, appearance, leave-class, sign-out, and account deletion/export actions.

## 6. The Class Representative Experience

Reps use all student features plus class management. **Manage Class** is on the Class tab.

### 6.1 Manage Class permissions

| Area | Rep capability |
|---|---|
| Class details and code | Edit class details, view/share/rotate/revoke the class code |
| Units and lessons | Create/edit/archive units; add, edit, move, or remove lesson entries; review unit enrollment/exclusion counts |
| Lecturers | Invite a lecturer by email to a specific unit; review pending/accepted/declined status; revoke or replace an assignment |
| Members | View class roster and join dates; remove a member; no approval needed for a valid join code |
| Groups | Create and manage group sets for any unit in the class |
| Class announcements | Publish and edit class-wide coordination notices |

Rep powers are class-scoped and enforced by the database. Rep authority does not grant access to another group's private submission contents, marks, grades, or feedback. A rep who is a member of a submitted group retains ordinary student access to that group's tasks, submission, and their own released result.

### 6.2 Unit enrollment and exceptions

When a student joins the class, Skola creates an active `unit_enrollments` row for each active unit. When the rep creates a unit, all currently active class members are enrolled automatically. The rep may explicitly exclude a student from a unit where the student does not take it; the change is recorded with actor, reason, and time, and removes that student from current unit content, roster, notifications, and future group eligibility. Restoring participation reactivates enrollment and runs the same group late-joiner rules. Lecturers can see the unit roster but cannot independently add or remove class students. A correction is made by the rep and audited.

### 6.3 Create a class and manually maintain the timetable

The rep creates a class by entering its class name, programme, year, semester, and an optional university label. In **Manage Class**, they add units using the unit name and code, then add each lesson using its day, start time, end time, and venue. Optional details can include an online link or a lesson note. The rep can edit, add, move, or remove lessons without importing files or regenerating a complex timetable.

Each schedule change updates only the selected unit schedule, dashboards, and relevant future lesson records. Affected active unit students and accepted lecturers receive a change notification. Past lesson history is retained. The lecturer is invited to each relevant unit and must explicitly accept. The app detects overlapping lesson entries within the same unit and blocks accidental duplicates; it warns about cross-unit student or lecturer clashes, with any permitted override requiring a reason and audit record.

### 6.4 Class announcements, member coordination, and handover

Class-wide announcements are for coordination and do not replace unit announcements. Reps see roster information needed for coordination, not other students' private academic work. Rep handover uses a developer-issued class-bound code and an atomic transfer, retaining a single active rep and an audit record.

## 7. The Lecturer Experience

### 7.1 One lecturer dashboard across universities

The Home and Courses views combine all accepted unit assignments. Each unit card shows the class and university labels for context. No account switch, university ownership, or duplicated lecturer profile is needed. A lecturer sees no unit until its invitation is accepted, and loses access when that assignment is revoked.

### 7.2 Unit-scoped Manage Class

An accepted lecturer opens **Manage Class** from the relevant unit menu. The lecturer can:

- View the students actively enrolled in that unit, their permitted roster details, and class context needed for teaching.
- View and manage the lesson schedule for the assigned unit: add, edit, move, or remove that unit's lesson entries.
- Create, edit, order, publish, or archive unit topics and organize materials under them.
- Publish unit announcements, resources, notes, and past papers.
- Create assignments, set assessments, grade, and release feedback.
- Create and manage group sets for that unit; monitor group work and submissions.

The lecturer cannot rotate the class join code, add/remove class members, invite staff, change class-wide details, enroll students, or edit other units unless separately authorized through an explicit role. The app presents only actions allowed by the server, but UI visibility is not the security boundary.

### 7.3 Class status and unit workspace

The lecturer's assigned lessons appear together across universities. A lesson status action offers **Online**, **Physical**, or **No Class**, optional comment/link/venue/time adjustment, an audience summary, and one **Send** action. A correction creates a new history entry and notification.

The Unit Workspace includes **Overview**, **Roster**, **Topics**, **Work**, **Resources**, **Notes**, **Announcements**, **Past Papers**, **Groups**, **Assessments**, and **Manage Class**. The roster is sourced from `unit_enrollments`, displays submitted/missing/late/awaiting-grade/graded states for the selected assignment, and filters by group or topic where applicable. Only an authorized lecturer can open submission content or grades for their unit.

### 7.4 Work and academic content

Lecturers create individual or group assignments inside a unit, optionally link them to a topic, set deadlines and late/attempt policies, attach instructions/files, review attempt history, grade, and release feedback. Assignment progress is derived from the student's or group's current submission state; completed work remains in unit history. Deadline changes append assignment history and update only affected unit students or assigned groups. Resources, topics, and notices are scoped to the assigned unit. A rep has the same access as any student to their own eligible work, but rep status grants no access to other students' or groups' private assessment or submission data.

## 8. Group System and Automatic Work Distribution

### 8.1 Unit-scoped group sets and eligible students

Every group set belongs to exactly one unit. Students can have different groups in different units. Only students with an active `unit_enrollments` row in that unit are eligible. A class rep may create or manage sets in units belonging to their class; an accepted lecturer may do so only in the assigned unit.

### 8.2 Create, preview, and publish

1. Open **Groups** from the relevant unit (or **Manage Class → Groups** as the rep).
2. Select or confirm the unit, enter a group count, and optionally name the set or identify its purpose/period.
3. Skola reads active unit enrollments, shuffles eligible students, and balances group sizes.
4. Show the complete preview. The creator may reshuffle before publication.
5. Publish atomically; persist the allocation and audit metadata, then notify affected students, the class rep for coordination, and accepted unit lecturers.

Every eligible student is assigned exactly once, no student is duplicated, and group sizes differ by at most one. Reject a group count below two or above the eligible student count before creating a publishable set. Store the draw metadata needed to audit who was included, who initiated it, and when. A preview is not visible as a final assignment to students.

### 8.3 Multiple sets, replacement, late joiners, and history

A unit can have multiple group sets for different assignments or periods. A set can be `draft`, `published`, or `retired`. Retiring a set prevents new work from using it but does not erase its groups, membership history, assignments, attempts, or grades. A replacement is a new set or an explicitly previewed new allocation version; it never silently rewrites a published assignment's group mapping.

Membership rows have stable IDs and join/leave timestamps. Rebalancing closes the old membership interval and creates a new one in one audited transaction. Existing submissions retain their own membership snapshots. Before publishing a rebalance, show affected groups and any open assignments; require the authorized manager to confirm how the change affects those assignments. A student newly enrolled in a unit after publication is placed in the smallest applicable group through an explicit logged membership event. If that group has already submitted, the late joiner is not added retroactively to the attempt snapshot or its released grades. A student leaving/excluded from a unit is removed from current eligibility without deleting historical membership or work. Group membership is independent between units.

### 8.4 Create and distribute group assignments

The lecturer selects the unit, group set, target groups, instructions, deadline, late policy, allowed submitter, attempt limit, and grading mode. They can choose:

**Same task for every group.** Create one task and map it to every selected group. All groups receive the same instructions and task files.

**Different tasks for different groups.** Create distinct task records/documents or questions, then map them to specific groups. Skola may propose a random mapping; the lecturer previews it, reshuffles it, or edits each group mapping manually before publication.

The task and attachment scope are explicit: individual-assignment attachments are visible to active unit students; for group assignments, a shared task/file is visible only to groups mapped to that task, and a task-specific file is visible only to its mapped groups and authorized unit lecturers. If there are fewer tasks than groups, the lecturer chooses whether tasks repeat across groups or selected groups are left without an assignment. If there are more tasks than groups, the lecturer chooses which tasks are unused or assigns multiple tasks to groups. No task or file is silently discarded. Publishing validates the selected unit, group set, groups, files, audience, and assignment in one transaction.

Each published group assignment creates one group submission container per assigned group, sends a notification only to those groups and the lecturer, and shows each group its members, all mapped tasks, instructions, attachments, deadline/countdown, submission status, receipt, and released feedback/grades. A group cannot open another group's task-specific files, even if it knows a file path or record ID.

### 8.5 Group submission attempts and membership snapshots

Each group has at most one submission container per assignment, even when it receives multiple tasks. The container links to every task mapping assigned to that group. Each attempt has one `submission_attempt_responses` row for every task mapping in that container; response files link to the corresponding response. The server rejects an attempt if any mapped task response is missing or if it includes a task not assigned to the group. A submission container may have multiple attempts only when the lecturer's `max_attempts` / resubmission policy permits it (default: one). Every attempt is immutable and records attempt number, server receipt time, submitter, overall content if any, task responses, late/offline flags, and a snapshot of the exact active group members at the moment of submission.

The snapshot records stable group-membership IDs and student IDs. Later group changes, unit exclusions, or class departures do not rewrite it. Snapshot history is the authoritative roster for grading, appeal review, and historical access. Students see their own group task, submission receipt, attempts, and released feedback/grades. A rep who is in the snapshot has the same access for that group and their own released result; rep authority does not expose other groups' attempt files/text, private feedback, or grades.

### 8.6 Group grading

At assignment creation, the lecturer selects one of three grading modes:

| Mode | Stored result | Student visibility |
|---|---|---|
| Shared group grade | One grade/feedback record for the group submission | Each student in the submission-time snapshot sees the released shared result. |
| Individual grades | A separate grade/feedback record per student in the submission-time snapshot | Each student sees only their own individual result. |
| Shared grade with individual adjustment | A group result plus optional per-student adjustment records | A student sees the shared result and their own adjustment, never another student's adjustment. |

Grade and feedback changes are versioned in an append-only grading history, with grader, timestamp, release state, and target student (where individual). Unreleased results are lecturer-only. Rep authority grants no grade or feedback access for students or groups they coordinate; a rep may see only the result released to them as a student in the submission-time snapshot.

### 8.7 Roster, progress, and notifications

The lecturer's unit Groups view shows every current group, its members, assigned tasks, which groups have not submitted, submitted/late status, submission and receipt timestamps, attempt/resubmission history, grading state, and controls to open submission text/files, provide feedback, grade, and release results. The student sees only their own unit group and its tasks, plus the receipt, allowed attempt history, and released feedback/grades for their submission-time snapshot. A rep has this same student access for their own group, while rep coordination views of other groups are limited to approved high-level progress counts.

Group publication, rebalancing, late enrollment, task distribution, submission receipt, grading release, and deadline changes notify only affected unit-enrolled students/groups and authorized staff. A notification deep link rechecks unit enrollment, current group membership, and assignment-specific permission at access time.

## 9. The Class Status Engine

The manually maintained unit lesson schedule is the source for scheduled lessons. Each dated lesson has a current status (`not_confirmed`, `online`, `physical`, or `no_class`) plus its scheduled or adjusted time, venue/link, and optional comment. A status update is append-only; the current view derives from the latest update.

Session generation may materialize upcoming dates from manually entered recurring lesson entries, respecting the class semester calendar and breaks. It does not import, infer, or extract a timetable from files. A rep can manage schedules across their class; an accepted lecturer can change only the assigned unit's lessons. Each edit records the editor, timestamp, prior/new values, and revision. Updates use an expected revision (optimistic concurrency). If another editor has saved first, the stale update is rejected with a conflict response; the user sees the latest schedule and can review/reapply their change. Completed lesson history is never overwritten.

Block overlapping schedule entries within the same unit. Detect cross-unit overlaps for students enrolled in both units and for lecturers assigned to both; warn before saving and require an auditable override if the overlap is intentional. Students and reps see a lesson only when they are active members of the class and enrolled in that unit. A lecturer sees lessons only for accepted units. Dashboard cards show today's lessons only; the full schedule is available in class/unit views. A status update, notification detail, and dashboard tag all reference the same lesson update record. Lesson change notifications go to current unit enrollments and accepted unit lecturers, not automatically to every class member.

## 10. Assessments: CAT 1, CAT 2 and Exams

Each unit may have CAT 1, CAT 2, and exam entries. The assigned lecturer sets date/time, duration, venue or online context, format, instructions, and status (scheduled, postponed, cancelled, completed). Students see countdowns and receive change notifications.

The reminder engine can prompt lecturers to set missing dates based on configured semester windows, repeating until the date is set. Students see a clear "Date not set yet" state; a rep may receive an operational reminder to follow up, but cannot set the assessment. Past papers remain unit resources filterable by year/type. Assessment dates are entered and edited in Skola; there is no registrar timetable import or calendar/timetable export.

## 11. Notifications and Reminders

Events create in-app notification rows with recipient, event reference, destination path, and deduplication key. A database webhook invokes a protected push function. Delivery failures are surfaced to logs; invalid device tokens are disabled. The Alerts feed remains the durable in-app view even when push is unavailable.

| Event | Recipients | Default timing |
|---|---|---|
| Student joined | Class rep | On successful enrollment |
| Lesson created or changed | Active students enrolled in that unit and its accepted lecturers | Immediately |
| Lecturer invitation / response | Invited lecturer / inviter | On issue or response |
| Group set published or changed | Affected unit-enrolled students, unit lecturers, rep for coordination | On publish |
| Group task distributed | Members of each targeted group and lecturer | On publish |
| Assignment published or deadline changed | Individual assignment: active unit enrollments; group assignment: members of its assigned groups only | Immediately |
| Submission received / grading released | Relevant group/student and assigned lecturer | On receipt / release |
| Assignment deadline approaching | Active unit students/groups not yet submitted for that assignment | 72h, 24h, 3h |
| Assessment set or changed | Unit students | Immediately |
| Assessment approaching | Unit students | 7 days, 1 day, 3h |
| Class announcement | Active class members | On publish |
| Unit announcement or resource | Active unit enrollments and accepted unit lecturers as appropriate | On publish; batch nonurgent uploads |
| Submission awaiting grading | Assigned lecturer | Day after deadline, then every 3 days |

Scheduled jobs use UTC internally and the class/university display timezone for user-facing times. Unique reminder keys prevent duplicate delivery. Quiet hours, preferences, batching, and local deadline notifications reduce noise; critical lesson changes and invitations remain available in Alerts.

## 12. Backend and Database Design

Postgres is the source of truth. Use UUID keys, `timestamptz` for instants, foreign keys, deliberate delete rules, check constraints, appropriate composite keys, and versioned migrations. Derived university labels may be copied for reporting only if maintained consistently; authorization queries must follow actual membership and assignment relationships.

### 12.1 Relationship diagrams

The diagrams below replace the old university-tenant diagrams. A university is descriptive class/unit context, not a parent identity or security boundary.

**End-to-end class → units → participants → group work**

```mermaid
erDiagram
  CLASSES ||--o{ CLASS_MEMBERS : enrolls
  PROFILES ||--o{ CLASS_MEMBERS : joins
  CLASSES ||--o{ UNITS : contains
  CLASS_MEMBERS ||--o{ UNIT_ENROLLMENTS : provisions
  UNITS ||--o{ UNIT_ENROLLMENTS : enrolls
  PROFILES ||--o{ UNIT_ENROLLMENTS : participates
  PROFILES ||--o{ UNIT_STAFF : accepts
  UNITS ||--o{ UNIT_STAFF : assigns
  UNITS ||--o{ GROUP_SETS : organizes
  GROUP_SETS ||--o{ GROUPS : contains
  GROUPS ||--o{ GROUP_MEMBERS : membership_history
  UNIT_ENROLLMENTS ||--o{ GROUP_MEMBERS : eligibility
  UNITS ||--o{ ASSIGNMENTS : owns
  GROUP_SETS o|--o{ ASSIGNMENTS : scopes
  ASSIGNMENTS ||--o{ ASSIGNMENT_TASKS : defines
  ASSIGNMENT_TASKS ||--o{ ASSIGNMENT_GROUP_TASKS : maps
  GROUPS ||--o{ ASSIGNMENT_GROUP_TASKS : receives
  ASSIGNMENTS ||--o{ SUBMISSIONS : collects
  SUBMISSIONS ||--o{ SUBMISSION_TASKS : covers
  ASSIGNMENT_GROUP_TASKS ||--o{ SUBMISSION_TASKS : binds
  SUBMISSIONS ||--o{ SUBMISSION_ATTEMPTS : versions
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_ATTEMPT_MEMBERS : snapshots
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_ATTEMPT_RESPONSES : answers
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_FILES : contains
  SUBMISSION_ATTEMPTS ||--o{ GRADING_EVENTS : grades
```

**Identity, class context, and access**

```mermaid
erDiagram
  PROFILES ||--o{ CLASS_MEMBERS : joins
  CLASSES ||--o{ CLASS_MEMBERS : contains
  CLASSES ||--o{ UNITS : contains
  CLASS_MEMBERS ||--o{ UNIT_ENROLLMENTS : provisions
  CLASSES ||--o{ UNIT_ENROLLMENTS : scopes
  PROFILES ||--o{ UNIT_ENROLLMENTS : participates
  UNITS ||--o{ UNIT_ENROLLMENTS : enrolls
  PROFILES ||--o{ UNIT_STAFF : accepts
  UNITS ||--o{ UNIT_STAFF : assigns
  UNITS ||--o{ UNIT_LECTURER_INVITES : invites
  PROFILES ||--o{ REP_GRANTS : receives
  CLASSES ||--o{ REP_GRANTS : scopes
  UNIVERSITIES o|--o{ CLASSES : labels
  SEMESTERS o|--o{ CLASSES : schedules
```

**Unit workspace, lessons, topics, and notifications**

```mermaid
erDiagram
  UNIT_ENROLLMENTS ||--o{ UNIT_TOPIC_PROGRESS : tracks
  UNITS ||--o{ TOPICS : organizes
  TOPICS ||--o{ UNIT_TOPIC_PROGRESS : progress
  TOPICS o|--o{ RESOURCES : groups
  TOPICS o|--o{ ASSIGNMENTS : groups
  UNITS ||--o{ TIMETABLE_SLOTS : schedules
  TIMETABLE_SLOTS ||--o{ CLASS_SESSIONS : materializes
  CLASS_SESSIONS ||--o{ SESSION_UPDATES : history
  UNITS ||--o{ ASSESSMENTS : has
  UNITS ||--o{ ANNOUNCEMENTS : publishes
  UNITS ||--o{ RESOURCES : stores
  PROFILES ||--o{ NOTIFICATIONS : receives
```

**Unit groups, assignments, attempts, snapshots, and grading**

```mermaid
erDiagram
  UNITS ||--o{ GROUP_SETS : organizes
  GROUP_SETS ||--o{ GROUPS : contains
  GROUPS ||--o{ GROUP_MEMBERS : has_over_time
  PROFILES ||--o{ GROUP_MEMBERS : joins
  UNIT_ENROLLMENTS ||--o{ GROUP_MEMBERS : eligible
  UNITS ||--o{ ASSIGNMENTS : owns
  GROUP_SETS o|--o{ ASSIGNMENTS : scopes
  ASSIGNMENTS ||--o{ ASSIGNMENT_TASKS : defines
  ASSIGNMENT_TASKS ||--o{ ASSIGNMENT_FILES : attaches
  ASSIGNMENT_TASKS ||--o{ ASSIGNMENT_GROUP_TASKS : maps
  GROUPS ||--o{ ASSIGNMENT_GROUP_TASKS : receives
  SUBMISSIONS ||--o{ SUBMISSION_TASKS : covers
  ASSIGNMENT_GROUP_TASKS ||--o{ SUBMISSION_TASKS : assigned
  ASSIGNMENTS ||--o{ SUBMISSIONS : collects
  SUBMISSIONS ||--o{ SUBMISSION_ATTEMPTS : versions
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_ATTEMPT_MEMBERS : snapshots
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_ATTEMPT_RESPONSES : answers
  SUBMISSION_ATTEMPTS ||--o{ SUBMISSION_FILES : contains
  SUBMISSION_ATTEMPTS ||--o{ GRADING_EVENTS : grades
```

### 12.2 Relationship and constraint summary

| Parent | Child | Relationship and key rule |
|---|---|---|
| `universities` | `classes`, optionally `units` | Optional descriptive label; changing a label does not grant or revoke access. |
| `semesters` | `classes` | Optional scheduling context; one class references at most one current semester. |
| `classes` | `units` | One-to-many; unit code is unique within a class. |
| `classes`, `profiles` | `class_members` | Many-to-many history; one active rep per class; whether one student may have multiple active classes is not yet decided. |
| `class_members`, `classes`, `units`, `profiles` | `unit_enrollments` | Each row is for a student who is/was a member of the unit's parent class; one-to-many from each class member to unit enrollments and from each unit to enrollments. Active enrollment is created automatically by default. |
| `class_members` | `unit_enrollments` | One active class membership provisions one enrollment row per active unit; class-member removal ends current unit enrollments transactionally. |
| `units`, `profiles` | `unit_staff` | Many-to-many; only accepted assignments grant lecturer access; a lecturer may be linked to units at many universities. |
| `units` | `unit_lecturer_invites` | Invitations scoped to one unit and email; acceptance creates `unit_staff`. |
| `units` | `timetable_slots` | One-to-many manual recurring lesson entries. |
| `timetable_slots` | `class_sessions` | One-to-many dated lessons; unique per slot and date where applicable. |
| `class_sessions` | `session_updates` | Append-only status history. |
| `units` | `group_sets` | One-to-many; every group set has exactly one unit. |
| `group_sets` | `groups`, `group_members` | Groups and membership belong to one set; a student appears at most once in a set. |
| `unit_enrollments`, `groups` | `group_members` | Only an actively enrolled unit student can be assigned; membership intervals remain as history. |
| `units` | `topics`, `assignments`, `assessments`, `resources`, `announcements` | Academic content is scoped to its unit; optional topic links must reference the same unit. |
| `unit_enrollments`, `topics` | `unit_topic_progress` | A student's progress record is permitted only for an active or historically valid enrollment in that topic's unit. |
| `assignments` | `assignment_tasks`, `submissions` | Assignment may define shared/different tasks and has one submission container per individual or group target. |
| `assignment_tasks`, `groups` | `assignment_group_tasks` | Explicit task-to-group mapping; group and task must belong to the assignment's unit and set. |
| `assignment_group_tasks` | `submission_tasks` | A group submission is bound to every exact task mapping assigned to that group. |
| `submissions` | `submission_tasks` | A submission container links its group to one or more assigned tasks; one container per group/assignment. |
| `submissions` | `submission_attempts` | Immutable numbered attempts; resubmission policy is enforced on the parent submission. |
| `submission_attempts`, `group_members` | `submission_attempt_members` | Immutable exact membership snapshot for each group attempt. |
| `submission_attempts`, `submission_tasks` | `submission_attempt_responses` | Each response is tied to one task mapping in the parent submission. |
| `submission_attempts` | `submission_files`, `grading_events` | Files belong to one attempt and optionally one task response; grades/feedback are versioned and target a group or individual student. |
| `profiles` | `notifications`, `push_tokens`, preferences | Personal rows; account deletion follows retention and anonymization policy. |

### 12.2.1 Foreign keys and delete behavior

Academic history is not physically deleted through ordinary app actions. Classes, units, topics, published assignments, group sets, memberships, submissions, attempts, snapshots, grades, and audit records are archived, ended, or anonymized. `RESTRICT` is the default when deleting a parent could orphan academic history. `CASCADE` is reserved for dependent, unpublished draft details or personal device/preferences during an approved privacy purge. Authorship references may become `NULL` after anonymization while the authored record remains.

| Table(s) | Foreign-key and delete behavior |
|---|---|
| `universities` | Referenced by classes, units, and semesters with `ON DELETE RESTRICT`; deactivate a university label instead of deleting it. |
| `semesters` | Class and calendar-break references use `RESTRICT`; archive the semester and preserve its dates. |
| `calendar_breaks` | Require an existing semester; retain with the semester; corrections are audited rather than cascading from app deletion. |
| `profiles` | User references are `RESTRICT` for academic membership/submissions; anonymize the profile in place. Personal token/preference rows may be purged by the account-deletion workflow. |
| `access_codes` | Redemption and grant references use `RESTRICT`; revoke/expire codes and preserve usage history. |
| `access_code_redemptions` | Require the code and user; append-only and never cascade-delete on code revocation. |
| `rep_grants` | Require the issuing code and student profile; revoke/consume the grant, never delete an active class authority silently. |
| `classes` | University/semester and academic children use `RESTRICT`; archive the class and end active memberships. |
| `class_members` | Class/profile references use `RESTRICT`; end membership with status/timestamp, preserving the row for unit-enrollment and submission history. |
| `units` | Class/university references and academic children use `RESTRICT`; archive the unit, which deactivates current enrollments without deleting its records. |
| `unit_enrollments` | Composite FKs require a matching class membership and unit/class pair, with `RESTRICT`; change status/end time rather than delete. |
| `unit_lecturer_invites` | Unit and inviter references use `RESTRICT`; revoke/expire the invitation and retain response history. |
| `unit_staff` | Unit/profile/invitation references use `RESTRICT`; set `revoked_at` to end access while preserving authorship and audit history. |
| `timetable_slots` | Unit reference uses `RESTRICT` when dated sessions/history exist; deactivate or set an effective end date instead of deleting. |
| `class_sessions` | Unit/slot references use `RESTRICT` or nullable `slot_id` only for an explicitly archived source; preserve completed sessions. |
| `session_updates` | Session reference uses `RESTRICT`; history is append-only. An anonymized sender reference may be `SET NULL`. |
| `lesson_edit_history` | Lesson/slot/session reference uses `RESTRICT`; entries are append-only and retained with schedule history. |
| `assessments` | Unit reference uses `RESTRICT`; archive/cancel an assessment and preserve its changes. |
| `topics` | Unit reference uses `RESTRICT`; archive a topic. Resources/assignments retain their topic link or an audited `SET NULL` if the topic is retired under a migration. |
| `unit_topic_progress` | Enrollment/topic references use `RESTRICT`; retain history when a topic or enrollment is archived. |
| `announcements` | Class/unit/topic references use `RESTRICT`; archive the notice. Author may be `SET NULL` only after anonymization. |
| `announcement_comments` | Announcement reference uses `RESTRICT`; archive with its notice. An anonymized author may be `SET NULL`. |
| `resources` | Unit/topic references use `RESTRICT`; soft-delete/archive the resource and retain its metadata. |
| `group_sets` | Unit/creator references use `RESTRICT`; retire a set rather than delete it. |
| `groups` | Group-set reference uses `RESTRICT` once published or referenced; retain groups for assignments and snapshots. |
| `group_members` | Group, unit-enrollment, and student references use `RESTRICT`; close the membership interval with `left_at`, never erase it. |
| `assignments` | Unit/topic/group-set references use `RESTRICT` once published; archive/close an assignment and retain its events and submissions. |
| `assignment_tasks` | Assignment reference uses `RESTRICT` once published; draft-only tasks may be removed with their unpublished draft assignment. |
| `assignment_files` | Assignment/task references use `RESTRICT` after publication; draft-only file rows/objects may cascade on draft cancellation after storage cleanup. |
| `assignment_group_tasks` | Assignment/task/group references use `RESTRICT`; preserve the mapping used by each submission. |
| `submission_tasks` | Submission and task-mapping references use `RESTRICT`; retain the tasks covered by every attempt. |
| `assignment_events` | Assignment/actor references use `RESTRICT` or actor `SET NULL` after anonymization; append-only. |
| `submissions` | Assignment, student/group, and task-mapping references use `RESTRICT`; retain the submission container for academic history. |
| `submission_attempts` | Submission/submitter references use `RESTRICT`; attempts are immutable and never cascade-deleted through the app. |
| `submission_attempt_members` | Attempt, student, and group-membership references use `RESTRICT`; immutable snapshots are retained with the attempt. |
| `submission_attempt_responses` | Attempt and submission-task references use `RESTRICT`; preserve each task response with its attempt. |
| `submission_files` | Attempt and optional response references use `RESTRICT`; files are retained for the configured academic retention period, then removed only by an audited retention job. |
| `grading_events` | Attempt/grader/target-student references use `RESTRICT` or anonymized actor `SET NULL`; events remain append-only. |
| `notifications` | Recipient reference may `CASCADE` only through approved personal-data deletion/retention cleanup; otherwise prune under the notification retention policy. |
| `push_tokens` | User reference uses `ON DELETE CASCADE` during approved account purge; disable/remove on sign-out or invalid token. |
| `notification_preferences` | User reference uses `ON DELETE CASCADE` during approved account purge. |
| `reminder_log` | Entity history is retained; a purged recipient may be `SET NULL` after retention while the idempotency/audit record remains. |
| `audit_logs` | Actor reference may be `SET NULL` after anonymization; entity references do not cascade; audit rows are append-only. |

### 12.2.2 Required indexes

Primary/unique keys and foreign-key lookup indexes are required in addition to the workload indexes below. The exact index definitions are versioned migrations and must be checked with query plans at expected class sizes.

| Table(s) | Required lookup or uniqueness indexes |
|---|---|
| `universities` | Unique `short_code`; active-label lookup. |
| `profiles` | Primary key `id`; no globally unique registration-number index. |
| `access_codes` | Unique `code_hash`; lookup by `(kind, revoked_at, expires_at)`. |
| `access_code_redemptions` | Unique `(code_id, user_id)` where appropriate; `(code_id, status, reserved_until)` and `(user_id, status)`. |
| `rep_grants` | `(user_id, scope, revoked_at)`; `(class_id, user_id)` for class-bound authority. |
| `class_members` | Unique `(class_id, user_id)` for the retained membership row; `(class_id, status, user_id)`, `(user_id, status, class_id)`, unique active rep per class, unique `(class_id, registration_number)` when present; active-class-per-student uniqueness only after that decision is resolved. |
| `unit_enrollments` | `(unit_id, status, student_id)`, `(student_id, status, unit_id)`, `(class_id, status)`; unique `(id, student_id)` for group-membership FKs; partial unique active `(unit_id, student_id)`. |
| `unit_lecturer_invites` | `(unit_id, normalized_email, status)`, `(lecturer_id, status)`, partial unique pending `(unit_id, normalized_email)`. |
| `unit_staff` | `(unit_id, revoked_at, user_id)`, `(user_id, revoked_at, unit_id)`, unique active `(unit_id, user_id)`. |
| `semesters` | `(university_id, is_current)`. |
| `calendar_breaks` | `(semester_id, start_date, end_date)`. |
| `classes` | Unique join-code hash; `(university_id, semester_id, is_archived)`. |
| `units` | Unique `(class_id, code)`; unique `(id, class_id)` for composite FKs; `(class_id, is_archived)`. |
| `timetable_slots` | `(unit_id, weekday, is_active, valid_from)`; exclusion constraint/index for overlapping active ranges within a unit. |
| `class_sessions` | Unique `(slot_id, session_date)` when slot-backed; `(unit_id, session_date)`, `(session_date, status)`. |
| `session_updates` | `(session_id, created_at DESC)`. |
| `lesson_edit_history` | `(slot_id, revision DESC)` and `(session_id, revision DESC)`; editor/time audit lookup. |
| `assessments` | Unique `(unit_id, kind)`; `(unit_id, starts_at, status)`. |
| `topics` | `(unit_id, state, position)`; unique `(unit_id, position)` where required. |
| `unit_topic_progress` | Unique `(unit_enrollment_id, topic_id)`; `(topic_id, state)` for lecturer views. |
| `announcements`, `announcement_comments` | `(class_id, created_at DESC)`, `(unit_id, created_at DESC)`, `(announcement_id, created_at)`; `(parent_id)`. |
| `resources` | `(unit_id, published_at DESC, kind)`, `(topic_id, kind)` where topic-linked. |
| `group_sets`, `groups` | `(unit_id, state, created_at DESC)`; unique `(id, unit_id)`, `(group_set_id, number)`, and `(id, group_set_id)`. |
| `group_members` | Unique `(id, student_id)`; partial unique current `(group_set_id, student_id)`; `(group_id, left_at)`, `(unit_enrollment_id, left_at)`. |
| `assignments` | `(unit_id, status, due_at)`, `(topic_id, due_at)`, `(group_set_id, status)`. |
| `assignment_tasks`, `assignment_files` | `(assignment_id)`, `(task_id)`; unique storage object path. |
| `assignment_group_tasks` | Unique `(assignment_id, group_id, task_id)` and `(id, assignment_id, group_id)`; `(task_id, assignment_id)` for task validation. A group may receive multiple tasks. |
| `submission_tasks` | Unique `(submission_id, assignment_group_task_id)`, `(id, submission_id)`, `(assignment_group_task_id, assignment_id, group_id)`; supports submission, task-map, and attempt-response FKs. |
| `assignment_events` | `(assignment_id, created_at DESC)`. |
| `submissions` | Partial unique `(assignment_id, student_id)` and `(assignment_id, group_id)`; unique `(id, assignment_id, group_id)` for group task mapping; `(assignment_id, status)`. |
| `submission_attempts` | Unique `(submission_id, attempt_number)`, `(submission_id, idempotency_key)`, and `(id, submission_id)`; `(submission_id, received_at DESC)`. |
| `submission_attempt_members` | Unique `(attempt_id, student_id)`; `(group_membership_id, student_id, attempt_id)`. |
| `submission_attempt_responses` | Unique `(attempt_id, submission_task_id)`, `(id, attempt_id)`, `(id, submission_id)`, and `(submission_task_id, submission_id, attempt_id)`. |
| `submission_files` | `(attempt_id)`, `(submission_attempt_response_id)`; unique storage object path. |
| `grading_events` | `(attempt_id, scope, target_student_id, version DESC)`; `(grader_id, created_at DESC)`. |
| `notifications` | Unique `(recipient_id, dedupe_key)`; `(recipient_id, created_at DESC)` and unread partial index. |
| `push_tokens`, `notification_preferences` | Unique Expo token; unique `user_id`. |
| `reminder_log` | Unique `(kind, entity_id, recipient_id, offset_label)`; `(sent_at)`. |
| `audit_logs` | `(entity_type, entity_id, created_at DESC)` and `(actor_id, created_at DESC)`. |

### 12.3 Table dictionary

**Identity and access**

| Table | Principal columns and constraints |
|---|---|
| `universities` | `id`, `name`, `short_code`, `timezone`, `is_active`. Descriptive/scheduling context only. |
| `profiles` | `id` (= auth user id), `role` (`student` / `lecturer`), `full_name`, `staff_title`, `department`, `deleted_at`. No `university_id` or globally unique student registration number; lecturer profile is global and rep powers are class-scoped. |
| `access_codes` | `id`, `code_hash`, `kind` (`lecturer_activation`, `rep_activation`, `rep_handover`), optional handover `class_id`, optional `intended_email`, `max_uses`, `use_count`, `expires_at`, `revoked_at`, `created_by`. Store only a cryptographic hash, never the plaintext code. No lecturer `university_id`. |
| `access_code_redemptions` | `id`, `code_id`, `user_id`, `status`, `reserved_until`, `redeemed_at`; unique constraints prevent double redemption. |
| `rep_grants` | `id`, `user_id`, `code_id`, scope (`class_creation` / `class_handover`), optional `class_id`, optional developer-configured `class_creation_limit`, usage count, grant/revocation dates. A handover grant must name its class. No implicit one-class limit. |
| `class_members` | `id`, `class_id`, `user_id`, `member_role` (`student` / `rep`), optional class-specific `registration_number`, status, `joined_at`, `left_at`; unique `(class_id, user_id)` and `(id, class_id, user_id)` support membership references; rep is a class-scoped extension for a student profile; unique `(class_id, registration_number)` when present and one active rep per class. Multiple active classes per student remain undecided. |
| `unit_enrollments` | `id`, `class_id`, `unit_id`, `student_id`, source (`class_join`, `unit_created`, `rep_override`, `restored`), status (`active`, `excluded`, `left`, `removed`, `archived`), join/end timestamps, actor, reason. Composite FKs require `(unit_id, class_id)` to identify the parent unit and `(class_id, student_id)` to reference `(class_members.class_id, class_members.user_id)`; unique `(id, student_id)` supports group-membership references. At most one active enrollment per student/unit. |
| `unit_lecturer_invites` | `id`, `unit_id`, normalized email, optional matched lecturer id, status, inviter, expiry and response timestamps; one live invitation per unit/email. |
| `unit_staff` | `unit_id`, `user_id`, `staff_role`, `added_at`, `revoked_at`, `invite_id`; only an accepted, non-revoked row authorizes lecturer access. No university ownership column. |

**Academic structure and lessons**

| Table | Principal columns and constraints |
|---|---|
| `semesters` | `id`, optional `university_id`, name, academic year, dates, optional expected CAT/exam windows. Used for planning/reminders, not authorization. |
| `calendar_breaks` | `id`, `semester_id`, date range, reason; prevents materializing scheduled lessons during configured breaks. |
| `classes` | `id`, optional `university_id`, optional `semester_id`, name, programme, year, join-code hash, rotation/expiry/revocation metadata, creator, archive state. Store no plaintext join code. |
| `units` | `id`, `class_id`, optional university label, code, name, description, archive state; unique `(class_id, code)` and `(id, class_id)` for composite FKs. |
| `timetable_slots` | `id`, `unit_id`, weekday, start/end time, venue, optional link/details, effective dates, active flag, revision, editor, updated time. Check end after start and block overlapping entries within a unit. |
| `class_sessions` | `id`, `unit_id`, optional `slot_id`, `session_date`, start/end, current status, venue/link/comment, current update metadata; unique slot/date when generated from a slot. |
| `session_updates` | `id`, `session_id`, status, venue/link/time changes, comment, `sent_by`, timestamp; append-only history, with status-change notification fan-out. |
| `lesson_edit_history` | `id`, nullable `slot_id`, nullable `session_id`, editor, prior and new values, revision, timestamp, optional conflict-override reason; exactly one of `slot_id` / `session_id` is set; append-only. A stale expected revision is rejected, not silently overwritten. |
| `assessments` | `id`, `unit_id`, kind (`cat1`, `cat2`, `exam`), date/time, duration, venue, format, instructions, status, `set_by`; unique `(unit_id, kind)`. |

**Content, groups, and coursework**

| Table | Principal columns and constraints |
|---|---|
| `topics` | `id`, `unit_id`, title, description, position, state (`draft`, `published`, `archived`), author, timestamps; unique `(id, unit_id)` and unique position per unit where applicable. |
| `unit_topic_progress` | `id`, `topic_id`, `unit_enrollment_id`, state (`not_started`, `in_progress`, `completed`), updated time; one progress record per enrollment/topic, visible to that student and authorized lecturer only. |
| `announcements` | `id`, `class_id` for class-wide notices or `unit_id` for unit notices, optional `topic_id`, `author_id`, title/body, pin and archive metadata; require exactly one audience scope and validate topic/unit consistency. |
| `announcement_comments` | `id`, `announcement_id`, author, optional parent, body, timestamps. |
| `resources` | `id`, `unit_id`, optional `topic_id`, kind (`resource`, `note`, `past_paper`), title/body, storage path or URL, optional exam year/type, uploader, publication/archive metadata. |
| `group_sets` | `id`, `unit_id`, name, purpose/period, group count, state (`draft`, `published`, `retired`), creator, allocation version/randomization audit metadata, published/retired times; unit is mandatory; unique `(id, unit_id)` supports same-unit composite FKs. |
| `groups` | `id`, `group_set_id`, number/name, optional leader; unique `(group_set_id, number)` and `(id, group_set_id)` for composite FKs. |
| `group_members` | `id`, `group_set_id`, `group_id`, `unit_enrollment_id`, `student_id`, joined/left times, actor/reason; composite FKs ensure group/set and student/enrollment identity; unique `(id, student_id)` supports immutable snapshots; a consistency trigger ensures the group, set, enrollment, and student share one unit; partial unique index allows one current group per student/set; historical intervals are retained. |
| `assignments` | `id`, `unit_id`, optional `topic_id`, title/instructions, scope (`individual` / `group`), optional `group_set_id`, grading mode (`shared`, `individual`, `shared_with_adjustments`), deadline/late cutoff, `max_attempts`, submit policy, status, author/publish time; optional topic and group set must belong to the same unit; group scope iff a group set is supplied. |
| `assignment_tasks` | `id`, `assignment_id`, title/instructions; unique `(id, assignment_id)` supports composite mapping FKs; one shared task may map to every group or distinct tasks may be mapped to selected groups. |
| `assignment_files` | `id`, `assignment_id`, optional `task_id`, private storage path, file name, size; composite FK/validation requires the task to belong to the assignment. In group assignments, task files are accessible only to mapped groups; a shared task's files are not visible to unassigned unit students. |
| `assignment_group_tasks` | `id`, `assignment_id`, `group_id`, `task_id`; unique `(assignment_id, group_id, task_id)` and `(id, assignment_id, group_id)`; composite FKs/validation enforce that task, group set, and unit agree. One group may receive multiple tasks. |
| `assignment_events` | `id`, `assignment_id`, actor, event type, before/after details, timestamp; append-only deadline, publication, and policy history. |
| `submissions` | `id`, `assignment_id`, exactly one target (`student_id` or `group_id`), current status and attempt pointer; partial unique `(assignment_id, student_id)` or `(assignment_id, group_id)`; unique `(id, assignment_id, group_id)` supports exact group task-mapping references. |
| `submission_tasks` | `id`, `submission_id`, `assignment_group_task_id`, `assignment_id`, `group_id`; unique `(submission_id, assignment_group_task_id)`, `(id, submission_id)`, and `(assignment_group_task_id, assignment_id, group_id)`; composite FKs require the selected task mapping and group to match the submission's assignment. One group submission links every mapping assigned to that group. |
| `submission_attempts` | `id`, `submission_id`, attempt number, submitter, server receipt/client-attempt times, idempotency key, optional overall content, status, late/offline metadata; unique `(submission_id, attempt_number)`, `(submission_id, idempotency_key)`, and `(id, submission_id)`, immutable after receipt. A retry with the same key returns the existing attempt without consuming another attempt. |
| `submission_attempt_members` | `attempt_id`, `student_id`, `group_membership_id`, snapshot time; immutable snapshot of exact group membership for each group attempt. Composite FK/unique rules ensure the referenced membership belongs to that student, while a validation trigger verifies it belongs to the attempt's submission group. Individual attempts identify their student directly. |
| `submission_attempt_responses` | `id`, `attempt_id`, `submission_id`, `submission_task_id`, response text/content, created time; unique `(attempt_id, submission_task_id)`, `(id, attempt_id)`, `(id, submission_id)`, and `(submission_task_id, submission_id, attempt_id)`; composite FKs require the attempt and task mapping to belong to the same submission. One immutable, non-empty response per task mapping in a submitted group attempt; it must contain text/content or have at least one attached response file. |
| `submission_files` | `id`, `attempt_id`, optional `submission_attempt_response_id`, private storage path, file metadata; immutable attempt-level files for individual work or task-response files for group work. A composite FK/trigger ensures a task response belongs to the same attempt and group's submission. |
| `grading_events` | `id`, `attempt_id`, grader, scope (`shared`, `individual`), optional target student, points/feedback, released time, event/version and timestamp; append-only; individual events target a member in the attempt snapshot. Current grade is a view over the latest applicable released event. |

**Notifications and operations**

| Table | Principal columns and constraints |
|---|---|
| `notifications` | `id`, `recipient_id`, event type, title/body, destination/data, timestamps, `dedupe_key`; unique `(recipient_id, dedupe_key)`. Do not use university id as an authorization key. |
| `push_tokens` | `id`, `user_id`, unique Expo token, platform, last-seen and disabled timestamps. |
| `notification_preferences` | `user_id`, category preferences, quiet hours. |
| `reminder_log` | `id`, reminder kind/entity/recipient/offset, sent time; unique key makes jobs idempotent. |
| `audit_logs` | `id`, actor, action, entity reference, metadata, timestamp; append-only, written by protected functions. |

### 12.3.1 Cross-table invariants

- `class_members.member_role = 'rep'` is allowed only for a `profiles.role = 'student'` account. Lecturer activation/teaching assignments never create rep authority.
- A `unit_enrollments` row must reference a student profile, the matching `(class_id, student_id)` membership, and the matching `(unit_id, class_id)` parent relationship. Active enrollment also requires an active class membership and non-archived unit.
- A group member must reference the active enrollment for the same unit and may have only one current group per set. Leaving/exclusion closes the interval; it does not delete it.
- A group assignment's `group_set_id`, task, group, task mapping, submission target, and files must all resolve to the same unit. Composite foreign keys are preferred; transactional validation triggers cover rules that cannot be expressed as a direct FK.
- Each assigned group has one submission container per assignment. `submission_tasks` must list exactly the task mappings assigned to that group; each attempt can respond only to those tasks.
- Each required group task has exactly one `submission_attempt_responses` row per attempt; the task mapping must belong to the same submission as the attempt. A response/file path cannot be used to address another group's task.
- A group attempt snapshots all active group members at receipt. Snapshot rows are immutable, each task response maps to one `submission_tasks` row for that submission, and any individual grade target must be one of the snapshot members.
- A student can read only their own individual submissions and released grades; a group member can read group attempts and released results only when they belong to the relevant submission snapshot. Each assignment's grading mode constrains valid shared/individual grade records. The rep receives only the explicitly designed aggregate/progress projection.

### 12.4 Database functions and triggers

All multi-row authorization-sensitive actions use transactional Postgres functions and verify `auth.uid()` and the relevant membership/assignment inside the transaction.

| Function | Responsibility |
|---|---|
| `validate_access_code(code, email)` | Return a generic valid/invalid result without consuming the code or disclosing its state. |
| `redeem_access_code(code)` | Atomically redeem an activation or handover code and create the appropriate profile/grant or transfer. |
| `create_class(...)` | Require an active class-creation grant with any configured allowance remaining; create class and rep membership; create a high-entropy join code. Do not hard-code a one-class cap. |
| `rotate_join_code(class_id)` | Require class rep; invalidate prior code and issue a replacement. |
| `join_class(code)` / `sync_class_unit_enrollments(class_id, student_id)` | In one transaction rate-limit and validate the code, create/reactivate class membership, and create/reactivate `left` enrollments for every active unit. Preserve any `excluded` enrollment; do not create an approval request. Record audit and notify the rep. Enforce the multiple-class policy only after the open product decision is resolved. |
| `create_unit(class_id, ...)` | Require class rep; create the unit and automatically enroll all current active class students. A rep may explicitly record unit exclusions afterward; ordinary joining never requires a per-unit action. |
| `set_unit_enrollment(unit_id, student_id, status, reason)` | Require class rep; exclude, restore, or correct a student's unit enrollment with actor and reason, update current group eligibility, and notify affected people. |
| `remove_class_member(class_id, student_id, reason)` | Require class rep; end class membership, change active unit enrollments to `left` (retain `excluded` status), and close current group memberships transactionally while retaining history and submission snapshots. |
| `archive_unit(unit_id)` / `restore_unit(unit_id)` | Require class rep; change active enrollments to `archived` and reactivate them for eligible active class members on restoration. Preserve excluded/left statuses and retain all unit records and history. |
| `invite_lecturer(unit_id, email)` | Require class rep for the unit's class; create or refresh a unit-scoped invitation. |
| `respond_invite(invite_id, accept)` | Match authenticated lecturer email; accept/decline and create/revoke unit staff atomically. |
| `create_or_update_lesson(..., expected_revision)` | Permit rep for class or accepted lecturer for that unit; validate times, detect overlaps, reject stale revisions, append edit history, update future schedule, and notify affected unit enrollments. |
| `set_session_status(session_id, ...)` | Require accepted lecturer for the unit; append status update, update current view, and notify eligible members. |
| `manage_topic(...)` / `set_topic_progress(topic_id, state)` | Require assigned lecturer to manage topics; students may update only their own progress for an enrolled unit. |
| `create_group_set(unit_id, n, ...)` | Require rep for class or accepted lecturer for unit; validate count; draw and persist a balanced preview transactionally. |
| `publish_group_set(id)` | Recheck creator's current authority, publish allocation, audit, and notify. |
| `rebalance_group_set(id, expected_version, ...)` | Require authorized manager; preview assignment impact; close/create membership intervals transactionally; retain snapshots and audit. |
| `publish_group_assignment(...)` | Require accepted unit lecturer; validate unit enrollment, selected set/groups, task mappings, files, audience, deadlines, and grading mode; persist mappings and targeted notifications atomically. |
| `submit_work(assignment_id, target_id, idempotency_key, ...)` | Validate active unit enrollment, task/group access, submitter eligibility, attempts, deadline, and individual/group scope; enforce one container per target and exact mapped task coverage; create each non-empty required task response, an immutable attempt, and exact membership snapshot transactionally. A retry with the same key returns the original receipt and does not consume another attempt. |
| `record_grade(attempt_id, ...)` / `release_grades(...)` | Require accepted lecturer for the unit; record shared/individual grading event, validate snapshot membership, and release only the intended grade/feedback audience. |
| `transfer_rep(class_id, code)` | Atomically update rep membership and record the handover. |

Triggers enforce immutable histories/snapshots, derived columns, updated timestamps, notification fan-out, and consistency constraints. Creating or restoring class membership provisions eligible unit enrollments; creating a unit enrolls every current class member. Removing a class member, excluding a student from a unit, or archiving a unit ends current access without deleting historical records. Restoring a class/unit reactivates eligible `left`/`archived` enrollments but never overrides an explicit `excluded` status. Authorization checks are never delegated to client-supplied university, class, unit, or group IDs.

### 12.5 Jobs, files, realtime, and lifecycle

- **Jobs:** Materialize upcoming lessons from manually entered schedule entries; send due reminders idempotently to active unit enrollments or specific groups; close assignments when configured; preserve retry/error visibility.
- **Storage:** Private buckets for resources, assignment files, and submission attempts. Paths are not authorization. Storage policies verify unit enrollment, accepted unit assignment, task-to-group mapping and membership, or submission-attempt ownership. A rep can read only task/submission files available to them as an enrolled student and member of the relevant group; rep authority grants no access to other groups' files. Files are served through short-lived signed URLs.
- **Realtime:** Publish only needed tables. RLS applies to change delivery; clients subscribe narrowly and unsubscribe when leaving a screen.
- **Views:** `unit_roster` derives current students only from active unit enrollments. Assignment progress is derived per enrollment/individual submission or assigned group. A rep-safe coordination view for other groups returns only approved status/count metadata; a separate student-authorized view may expose the rep's own eligible group work and released result. Views use invoker permissions or narrowly reviewed functions.
- **Indexes:** Index `class_members` by user/class/status; `unit_enrollments` by student/unit/status and unit/status; `unit_staff` by user/unit/active status; class/unit relationships; lesson date/status; topics by unit/publication order; assignments by unit/deadline/topic; submissions by assignment/student/group; group membership by set/student/current status; notifications by recipient/time; and code hashes.
- **Lifecycle:** Archive classes/units; retain academic history under an explicit retention policy. Account deletion anonymizes authored academic records as needed and removes personal device tokens/preferences. Backups and restore tests are required.
- **Migrations and tests:** Version all schema changes. Use database tests for positive and negative RLS cases, transactional joins, invitations, group allocation, and cross-university lecturer assignments.

## 13. Security, Privacy and Data Isolation

### 13.1 Authorization model

RLS is enabled on every exposed table and private storage bucket. With no matching policy, access is denied. Policies and server functions use:

- `is_active_class_member(class_id)` for a student's class access.
- `is_class_rep(class_id)` for class-wide management.
- `is_unit_student(unit_id)` for an active `unit_enrollments` relationship plus valid parent-class membership.
- `is_unit_manager(unit_id)` for a scoped role check, not a blanket grant to every unit action. Each mutation additionally checks its action-specific capability: reps can manage parent-class structure/schedules and groups; lecturers can manage assigned-unit academic content/schedules and groups.
- `is_unit_staff(unit_id)` for a lecturer's accepted, active unit assignment.
- `is_group_member(group_id, assignment_id)` for current or submission-snapshot access to that specific group/task.
- Assignment/task-specific checks for target audience, `submission_attempt_responses`, submission attempts, grades, feedback, and private storage objects. A group file is available only through the groups mapped to that task; a student cannot access another student's individual submission.

A rep's student permissions are evaluated independently of their class-rep grant. Current or submission-snapshot membership permits access only to that rep's own group's mapped tasks, attempts, and released result; coordination authority alone never grants private group access.

Private helper functions live in a non-exposed schema, use a fixed search path, and are reviewed for safe `SECURITY DEFINER` behavior. Use separate policies for select/insert/update/delete and correct `USING` / `WITH CHECK` conditions. Views use invoker permissions where supported. Authorization must be tested with actual user roles, not inferred from client filters.

### 13.2 University context is not a security boundary

`profiles` has no single `university_id`. Lecturer access is derived from accepted `unit_staff` rows. A lecturer can hold accepted assignments in multiple universities and sees them under one account. University labels can be kept on classes, semesters, and units for identification, time-zone display, reporting, and administration. They must not be used by themselves in RLS, code redemption, invitation matching, lecturer signup, or account switching.

Class membership is necessary for student class-home access, but is not by itself enough to read unit-specific data. A student must also have an active unit enrollment for that unit; the default synchronization functions create that relationship automatically. An explicit unit exclusion therefore blocks that unit's roster/content/notifications while preserving access to other enrolled units. For historical submissions, access is checked against the attempt's immutable membership snapshot and published/released status. Lecturers require an accepted unit assignment. When the applicable relationship is absent or revoked, access is denied even if the user knows a row ID or university name.

### 13.3 Permission policy summary

| Data | Student | Rep | Lecturer |
|---|---|---|---|
| Profile and roster | Read/update self; see permitted names of active peers in enrolled units | Same, plus class roster coordination details | See only students actively enrolled in assigned units |
| Class and membership | Read active own class | Manage own class and membership | Read class context for assigned units; no membership mutation |
| Unit enrollment | Read own active unit enrollments | Manage enrollment/exclusion for own class | Read roster/enrollment state for assigned units; cannot enroll/remove students |
| Units, topics, and lessons | Read published content only in enrolled units | Manage units and permitted class/unit schedules; no topic authoring or private topic progress | Manage topics and lessons only in accepted units |
| Group membership | Own group details and applicable snapshot | Manage allocation metadata for own class; own group as a student | Manage/monitor groups for accepted unit |
| Assignments/resources/assessments | Read published content for enrolled unit; submit own eligible work | Same as student for own eligible work; no access to other groups' private tasks | Manage content for accepted unit |
| Submissions and grades | Own submission or group submission if in its snapshot | Same as student for own work/group and own released result; no other groups' content/files or students' grades/feedback | Full attempt access and grading for accepted unit |
| Access codes/audit records | No access | No access | No access |

### 13.4 Codes, secrets, and privacy

Codes are hashed, rate-limited, expiry-checked, optionally email-bound, revocable, and audited. Class codes are high-entropy, rotatable, and reveal no information when invalid. Secrets and service-role keys remain server-side. Minimize personal data, use signed private file URLs, define retention and deletion behavior, and review Kenyan data-protection requirements and institutional policies before launch.

## 14. Accessibility, Offline and Interface Standards

- Minimum 48 dp touch targets, scalable text, screen-reader labels, WCAG AA contrast, and text/icons in addition to color.
- Compact cards, one primary action per screen, skeleton loading, and clear recovery-oriented errors.
- Last-synced schedules, dashboards, and recent alerts remain readable offline with an “Offline” label and timestamp.
- Previously opened resources may be cached subject to device storage and logout cleanup.
- Sending or publishing shared communications, notes, materials, schedules, and membership changes requires a connection. Local drafts may be saved offline but are not delivered until explicitly published online.
- A lesson/status change is never reported as sent until the server confirms the transaction.
- Offline submission queues use idempotency keys and retain both client-attempt and server-received times. The server applies the documented late policy; device time alone is not authoritative.
- Local reminders supplement server notifications; they do not replace the durable Alerts feed.
- Paginate rosters and content, compress uploads, and limit realtime subscriptions.

## 15. Edge Cases and How Skola Handles Them

| Situation | Handling |
|---|---|
| Valid class code entered | Student becomes an active class member and is automatically enrolled in all active units; no rep or per-unit approval queue. |
| New unit created for an existing class | All active class members receive an active unit enrollment; any subsequent exclusions are explicit and audited. |
| Student excluded from or restored to a unit | Rep changes only that unit enrollment with a reason; other unit access stays unchanged; group eligibility and notifications update. |
| Student leaves/is removed from class | Class access ends and active unit enrollments become `left`; explicit unit exclusions remain recorded. Past group membership, attempt snapshots, and academic history remain. |
| Unit archived | Active unit enrollments become `archived`; explicit exclusions remain. Unit content, groups, assignments, grades, and audit history are retained for authorized historical access. |
| Expired, revoked, or mistyped code | Generic error; rate limit attempts; do not reveal whether the code existed. |
| Leaked class code | Rep rotates or revokes it; current memberships stay intact. |
| Lecturer invited to another university | Same lecturer account accepts; unit appears alongside existing assignments without switching accounts. |
| Invitation email does not yet have an account | Invitation remains pending and can be claimed by the verified matching email after signup. |
| Lecturer invitation revoked | Access to that unit ends immediately; other accepted units remain available. |
| Lecturer tries to manage unrelated unit or class membership | Database denies the action. |
| Rep accesses group work | A rep who is a member of the submission-time snapshot can read that group's mapped tasks, submission, and their own released result; requests for another group's content/files or another student's private results are denied. |
| Two people edit a lesson at once | Optimistic revision check rejects the stale write; editor sees latest values and may review/reapply; both edits are auditable. |
| Unit schedule changes | Future relevant schedule is updated; affected unit enrollees are notified; completed history remains. |
| Overlapping lesson entries | Same-unit overlaps are blocked. Cross-unit student/lecturer conflicts warn and require a reasoned, audited override if allowed. |
| No confirmed lesson status | Show NOT CONFIRMED honestly and remind the assigned lecturer. |
| Student joins a class with existing units | Create class membership and active unit-enrollment rows transactionally; populate the unit list immediately. |
| Student joins a unit after groups publish | Add to the smallest eligible group through an explicit logged membership event. |
| Student leaves a unit/class after groups publish | End active enrollment/group membership without deleting submissions or snapshots; rebalance explicitly if needed. |
| Group set is replaced or retired | Create a new set or allocation version; old assignments continue to reference their original groups and history. |
| Published groups are rebalanced with open assignments | Show affected tasks and groups first; require explicit confirmation; record membership intervals and preserve submission snapshots. |
| Too many groups for current students | Reject with a clear message before publishing. |
| Fewer/more tasks or documents than groups | Lecturer chooses repeat/unassigned or unused/multiple mapping in a preview; never silently discard a task or file. |
| Group-specific task file is guessed by another group | Storage policy denies access unless the viewer belongs to the task's mapped group or is its assigned lecturer. |
| Group assignment is resubmitted | One submission container remains per group; each allowed resubmission is a separate immutable attempt. |
| Group members change after submission | Attempt retains an immutable membership snapshot; later membership edits do not change grading/appeal history. |
| Lecturer uses individual group grading | Each member, including a rep, sees only their own released individual result; other students cannot read it. |
| Offline submission or wrong device clock | Preserve attempt/receipt times; server applies policy and flags offline work for review. |
| Push permission unavailable | Keep notification in Alerts; show a non-blocking explanation. |
| Lecturer's units span multiple universities | One account and one Courses view; labels distinguish context; no cross-account tenancy restriction. |
| Class rep handover | Class-bound code and atomic transfer; one active rep; audit record. |
| Network fails during schedule/status mutation | No success-shaped response; show that nothing was committed and allow retry. |

## 16. Day-in-the-Life Walkthroughs

**Student — Amina.** Amina signs up, confirms email, and explores the empty dashboard. Her rep shares a valid class code. Amina enters it in the Class tab and is enrolled immediately in the class and its active units. Her distinct unit workspaces load with rosters, topics, learning materials, deadlines, and assessment dates. She marks a topic in progress, sees a different group in each unit, submits one group attempt, and later sees the immutable receipt and released grade in completed work.

**Class rep — Brian.** Brian signs up as a student and redeems a separate rep code. He creates a class under the explicitly configured grant, adds units, and manually enters lessons. Students who join are auto-enrolled into the units. Brian excludes one student from a unit they do not take, with an audit reason; he invites lecturers and shares the class code. In one unit, he previews and publishes a balanced group set. He can coordinate progress counts for all groups; if assigned to a group, he uses ordinary student access for that group's work and his own released result, but cannot inspect other groups' submissions or other students' grades.

**Lecturer — Dr. Mwangi.** Dr. Mwangi has one lecturer account. Reps at two universities invite her to different units. She accepts both; both appear together in Courses with their institution labels. For one unit, she publishes ordered topics, edits a lesson with revision checking, creates a group assignment with different tasks for selected groups, previews and manually adjusts the mapping, and sets group-with-individual-adjustment grading. She reviews attempt snapshots, resubmissions, and grades, then releases each student's permitted result. She cannot rotate either class code, enroll/remove students, or inspect an unrelated unit.

## 17. Roadmap: MVP and Later Phases

| Phase | Scope |
|---|---|
| A1: Foundation | Student/Lecturer signup; separate class-scoped rep grants; one lecturer profile across contexts; class creation; manual unit/lesson entry; direct class-code enrollment with automatic unit enrollment; invitations; RLS and audit tests. |
| A2: Daily core | Unit roster and schedule; today's lesson dashboard; status/edit history and conflict handling; unit-scoped notifications; Alerts, push, deep links, preferences, and reminders. |
| A3: Unit workspaces | Topics and student progress; notes/resources; unit announcements; individual assignments, immutable attempts and history; grading/feedback; assessments and completed-work tracker. |
| A4: Groups | Unit-scoped sets creatable by reps or accepted lecturers; enrollment-based balanced draws; multiple sets and lifecycle; same/different tasks; private file access; snapshots, resubmission, configurable grading, monitoring and tests. |
| Phase B | Admin tooling, read counts, richer Q&A, calendar sharing of assessment dates if explicitly desired, localization, low-data improvements, accessibility audit, and broader offline support. |
| Phase C | Institutional SSO, analytics, tablet layout, optional university-admin role, and other institution integrations that do not import/export timetable files. |

**Explicit exclusions:** Excel/PDF timetable import, OCR/extraction, registrar timetable import, timetable export, and related pipelines are not in any phase. Reps maintain lesson schedules directly in Skola. Skola is not a full LMS, video-conferencing service, payment system, online quiz engine, or campus news feed.

## 18. Acceptance Criteria and Risks

### 18.1 Acceptance tests

| Area | Test | Pass condition |
|---|---|---|
| Single lecturer identity | Accept assignments in two universities; revoke one | Both units appear in one account; revoking one does not remove access to the other. |
| No university security boundary | Attempt reads/writes with mismatched university labels but valid/invalid memberships | Membership/assignment alone determines access; label never grants or denies by itself. |
| Class isolation | A student from Class A requests Class B class, unit, roster, or content IDs | All reads/writes are denied unless the required membership exists; guessing IDs or matching a university label grants nothing. |
| Direct class join | Join with valid, expired, revoked, and invalid codes | Valid code enrolls immediately; other codes fail generically; no approval row or queue exists. |
| Signup and rep scope | Sign up Student; redeem a rep code; create/hand over classes | Rep remains a student; no third account type; handover is separate; no implicit one-class limit is enforced. |
| Automatic unit enrollment | Join a class with existing units; add a unit after students joined | Existing units enroll the joiner; a new unit enrolls all current active class members; roster is populated without manual requests. |
| Unit exclusion/history | Exclude/restore a student; leave/remove from class; archive unit | Access and notifications stop for the affected unit; unrelated units continue; enrollment history remains. |
| Unit roster isolation | Student is excluded from one unit but active in another | The excluded unit's roster/content is denied; the other unit remains available. |
| Topics and progress | Lecturer drafts/publishes/reorders topic; student updates progress | Draft is staff-only, published topic is visible to enrolled students, progress is private and unit-scoped. |
| Join abuse protection | Exceed invalid-code threshold | Account-level rate limit applies without leaking code state. |
| Manage Class scope | Rep and lecturer attempt permitted and forbidden operations | Rep class powers work; lecturer manages only accepted unit; class code/membership controls remain rep-only. |
| Lecturer assignment revocation | Revoke lecturer from Unit A while they retain Unit B | Unit A access ends immediately; Unit B remains accessible through the same account. |
| Group creation | Rep and unit lecturer each create group set | Both succeed only within authorized scope; group set always has one unit. |
| Group allocation | Draw 8 groups from 87 students | Every eligible student appears once; sizes differ by at most one; publish is atomic and audited. |
| Group set lifecycle | Create second set, retire first, rebalance published set | Sets remain unit-scoped; historic assignments keep their group mapping; changes are previewed and audited. |
| Late joiner | Join after unit group set published | Student is placed in smallest eligible group and notified. |
| Group tasks | Same task to all groups; distinct tasks; fewer/more tasks than groups | Mapping and file audience are explicit; preview/manual adjustment works; no upload is silently discarded. |
| Group submissions | Attempt submission as leader/nonleader, duplicate/retry with the same key, empty/missing/extra task response, and resubmission with multiple assigned tasks | Configured submitter policy enforced; one container per group/assignment links all mapped tasks; each attempt has exactly one non-empty response for every mapped task, rejects missing/foreign tasks, and is immutable and bounded by policy. Same-key retries return the same receipt. |
| Group snapshots | Change group membership after a submitted attempt | Attempt snapshot is unchanged and remains the basis for grading and historical access. |
| Group grading | Shared, individual, and shared-with-adjustments modes | Correct records are stored; each student, including a rep, sees only permitted released results for their own submission-time snapshot; no student sees another student's individual adjustment. |
| Group privacy | Rep queries another group's content/file/grade; another group guesses task/submission path | Denied by RLS and Storage; a rep who is a member of the target group's snapshot and assigned lecturers get only their allowed access. |
| Individual submission privacy | A student queries another student's individual attempt or grade | Denied, including by direct ID; the owner and assigned lecturer retain intended access. |
| Unit notification audience | Exclude a student from Unit A but leave them enrolled in Unit B; publish in both | Unit A events are not delivered to the excluded student; Unit B events are delivered as configured. |
| Notification scope | Publish class, unit, and group-specific announcements/assignments | Class events reach active class members; unit events reach current unit enrollments; group events reach only assigned groups and authorized staff; dedupe and deep-link authorization are enforced. |
| Assignment and grading history | Change a published deadline, record a grade, revise feedback, and release results | Each change is appended; prior attempts/grades remain auditable; only intended students receive released feedback/grades. |
| Schedule editing | Rep edits class lesson; lecturer edits assigned/unrelated unit; concurrent stale edit | Authorized edits work; unrelated unit denied; stale revision rejected with latest version; affected unit members notified. |
| Timetable exclusions | Search product, roadmap, and backend requirements | No import/export/OCR/registrar timetable workflow or pipeline remains. |
| Assignment and grading | Individual and group submissions, deadlines, release | Correct uniqueness, membership checks, roster states, private grades, and reminders. |
| RLS coverage | Test every exposed table/storage bucket as student, rep, and lecturer | All allowed cases work and all unauthorized reads/writes fail. |
| Notifications | Retry scheduled reminder and push delivery | In-app item is durable; deduplication prevents duplicate reminders. |

### 18.2 Risks and mitigations

| Risk | Mitigation |
|---|---|
| Incorrect RLS helper creates overbroad access | Test both allowed and denied cases for every table and storage object; review privileged functions. |
| Lecturer's global identity complicates email matching | Normalize and verify email; invitations attach to unit, and acceptance checks the authenticated account. |
| Schedule edits affect existing sessions | Define future-only propagation; preserve completed records and audit every edit. |
| Rep expects to inspect group work | Show coordination metadata for other groups only; allow ordinary student access to the rep's own eligible group and released result, enforced separately at database/storage layers. |
| Student code is shared outside the class | High-entropy codes, rate limits, revocation/rotation, and audit records. |
| Notification fatigue | Preferences, quiet hours, deduplication, and batching. |
| Offline submission timestamp disputes | Show client attempt and server receipt times; do not treat device time as definitive. |
| Scope creep into LMS/import workflows | Keep the explicit exclusions and phase scope above as acceptance criteria. |

## 19. Assumptions and Recommended Additions

### 19.1 Explicit defaults

1. One lecturer account can hold accepted assignments across many universities.
2. University names remain optional context on classes/units and may provide a display timezone; they are not authorization tenants.
3. A valid class join automatically enrolls the student into all active units; a rep may explicitly exclude a student from a unit and the action is audited.
4. A rep activation code grants class-creation capability according to developer-configured scope/limit; no one-class default is hard-coded. A class-bound handover code transfers only that class's rep authority.
5. Each unit may have multiple accepted lecturers; each lecturer's access is individually scoped to accepted units.
6. Either a class rep or accepted lecturer may create a group set for an authorized unit.
7. A group set is unit-scoped; group history, submission attempts, membership snapshots, and grading events are retained.
8. Lesson schedules are entered and maintained manually in the app. No timetable files are imported or exported.
9. Times are stored as instants in UTC where applicable and displayed using the class/university context timezone; weekly recurring times remain local `time` values.

### 19.2 Decisions for later confirmation

These are not blockers to the corrected architecture:

- Whether students may hold multiple active class memberships at once. Do not enforce the previous one-active-class assumption until this is confirmed.
- Whether a lecturer assignment should support finer-grained permissions than the unit-scoped lecturer role described here.
- Whether the class rep may exclude a student from a unit in every institution or whether selected programs need a different approval workflow. Default remains automatic enrollment with a rep-recorded, auditable override.
- Which specific class-creation limits should be configured on rep activation codes. No universal one-class limit is assumed.
- Whether students' topic-progress indicators should be visible to lecturers by default or remain private unless a student opts in.
- The production retention period and legal basis for keeping anonymized submissions and audit records.
- Whether the optional later Phase B assessment-calendar sharing should ship.

## 20. Sources

The product behaviors and original detailed feature scope are retained from **Skola Product Specification v2.0**. The following platform documentation supports the implementation guidance; platform-specific behavior should be rechecked against current versions during implementation:

- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Database Functions: https://supabase.com/docs/guides/database/functions
- Supabase Realtime: https://supabase.com/docs/guides/realtime
- Supabase Edge Functions: https://supabase.com/docs/guides/functions
- Expo Notifications: https://docs.expo.dev/versions/latest/sdk/notifications/
- Kenya Data Protection Act, 2019: https://new.kenyalaw.org/akn/ke/act/2019/24/eng@2019-11-25
