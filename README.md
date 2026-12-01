# Skoola

Skoola is currently a **local-first testing app** built with Expo and React Native. It stores accounts and academic records in an SQLite database on the device running the app. It does not currently have a shared cloud backend.

## Run the app

Requirements: Node.js 18 or later and npm.

```bash
npm install
npm start
```

`npm start` starts Expo in Expo Go mode. Scan the displayed QR code with Expo Go on a phone. Keep the computer and phone on the same network. Press `a` in the Expo terminal to open an available Android emulator.

## Test the local account workflow

The database is shared by accounts **inside one app installation**. Sign out before switching accounts; creating another account does not erase the first account.

1. Create a regular Student account.
2. Sign out and create a separate student account for the Class Rep test.
3. In the Rep account's Settings, activate Class Rep access with an unused development code, then create the class.
4. Sign out and use the regular Student account to join the class with its join code.
5. Sign in as the Rep, create a unit, and invite the Lecturer using the Lecturer account's exact email address.
6. Sign in as the Lecturer, accept the invitation, and create assignments. Submit work as a student, then grade and release it as the Lecturer.
7. Check that individual grades are visible only to the submitting student and group grades are visible to the group members. Close and reopen the app to check local persistence.

Development Rep codes are `SKOLADEV2026` and `REP2026`. They are local, single-use testing tokens; they are not secure authorization credentials.

## Where data is stored

- Accounts, class membership, units, assignments, submissions, and grades are stored in the local `skoooola.db` SQLite database.
- Students are connected to class data through class membership and unit enrollment. Lecturers are connected to units by accepting an invitation addressed to their account email.
- Records are local to the app installation. Uninstalling the app or clearing its storage can remove them.
- The sync outbox is only a local queue; it does not upload data.

**Two phones do not share data.** A Lecturer using one phone and a Student using another phone will have separate databases. Assignments, submissions, grades, and alerts created on one phone will not appear on the other. Using the same email on both phones does not link their local databases.

## Database migration warning

The app applies SQLite migrations on startup. Migration 003 is a one-time removal of local test records: if its version is not already recorded in `schema_migrations`, startup clears the local accounts and academic records while keeping the database file and schema. It does not repeat after its marker has been recorded. Back up any data you need before installing or opening a build that may not have applied this migration yet.

Other migrations add schema and do not clear user records.

## Production and backend status

There is no production authentication or cloud sync yet. A production-mode build disables local Rep activation and handover because those actions require server authorization. Development activation-code strings may still be present in the bundled JavaScript; they are not secrets and must never be treated as production credentials.

To support real communication across phones, Skoola needs a trusted backend with shared authentication and a database, access rules for class memberships and lecturer invitations, and file storage for uploaded work. Real-time updates and push notifications would require additional services. Until then, test cross-role workflows on one device by signing out and switching accounts.

## Tests

```bash
npm test
```

`npx expo export --platform android` can check that the Android JavaScript bundle builds; it does not create a signed installable Android release.
