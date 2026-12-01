# Skoola local-testing status

## Current architecture

The app currently uses a local-first model backed by `expo-sqlite` (`skoooola.db`). Creating an account, joining a class, creating units and assignments, submitting work, and releasing grades are local operations. The active account is stored locally; class membership and accepted unit invitations connect accounts to shared academic records.

- Student and Class Rep are both student accounts. Rep privileges are granted to a student account for a specific class after entering a local development activation code in Settings.
- Students see units through their class membership and unit enrollment.
- Lecturers see a unit only after accepting an invitation addressed to their account email.
- Individual grades are filtered by the submitting account. Released group grades are visible to the student account IDs in the group snapshot.
- Profile settings are stored per account. The password-change form now updates the local password hash.

Relevant implementation: [local database](./services/database/LocalDatabase.ts), [class access and membership](./services/repositories/ClassRepository.ts), [unit and lecturer access](./services/repositories/UnitRepository.ts), and [assignments and results](./services/repositories/AssignmentRepository.ts).

## Persistence and data-removal behavior

Schema migrations 001–007 are applied by the app when it opens its local database. Migrations 004–007 add account-scoped memberships, group workspaces, assignment-specific group sets, and resource alerts. They do not clear user data.

Migration 003 is a one-time local QA reset. If its version is not yet recorded in a device’s `schema_migrations` table, the next app startup deletes local accounts, sessions, classes, units, assignments, submissions, and other listed test records. It preserves the database file and schema. It does not repeat after its migration marker is recorded. This was added for the requested placeholder-data removal.

**The device database was not opened or changed during this work, so it is unknown whether migration 003 has already run on the test phone.** If the phone contains data you need to keep, back it up before opening this build.

## Verification completed

- Applied migrations 001–007 to an in-memory SQLite database and checked migration markers, foreign keys, and resource-alert inserts.
- Exercised the actual local repository flow with separate in-memory accounts: student Rep activation, another student joining the class, invitation by lecturer email and acceptance, group submission and shared grade visibility, individual-grade privacy, and password change.
- `npm test`: passed (1 suite, 3 tests).
- `npx expo export --platform android`: passed; this verifies the Android JavaScript bundle, not a signed APK or a real-device run.
- Targeted ESLint on changed account/database files: 0 errors; 10 style warnings remain.
- Full `npm run ts:check` still fails with 270 project-wide errors, including errors in older/unused web components. No TypeScript errors were reported in the changed account, database, or repository files.

The SQLite and repository-flow checks used an in-memory database adapter. They do not prove Expo Go/device behavior or inspect the phone’s stored migration version.

## Still out of scope / production limitations

- There is no remote backend or cloud authentication. Data does not synchronize between separate phones or installations.
- The sync outbox is a local queue only; it does not upload submissions.
- Push notifications and email summaries are not configured.
- Rep activation codes (`SKOLADEV2026` and `REP2026`) are local, single-use development tokens, not secure production authorization. They are seeded only in development; production startup removes any remaining copies, and local activation/handover is disabled in production builds. Metro still includes the guarded code strings in the JavaScript bundle, so they must not be treated as secrets; production authorization must be server-side.
- Local password hashing and local account storage are for development testing only, not production authentication.

Cross-device sharing, production authentication, server-validated Rep privileges, and real upload/sync require a trusted backend.

## Remaining verification before considering the test workflow ready

Run the app on the target phone and test, in order:

1. Create a normal Student account.
2. Sign out; create a separate student account for the Rep test and activate it with an unused development code.
3. Sign out; use the Student account to join the Rep’s class using its join code.
4. Sign in as the Rep, create a unit, and invite the Lecturer using the Lecturer account’s exact email.
5. Sign in as the Lecturer, accept the invitation, create assignments, grade/release results, and confirm the student accounts see only their own individual grades and their shared group grades.
6. Close and reopen the app, sign into each account, and confirm local records persist.

The UI/device walkthrough has not yet been performed. Until it passes, the app is repository-tested for same-device workflows but should not be described as fully device-verified or production-ready.
