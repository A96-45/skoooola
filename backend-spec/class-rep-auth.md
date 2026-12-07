# Class Rep authorization

Class Rep is a class-scoped student permission, not a global account role. The
global `app_user_roles` table remains limited to `student` and `lecturer`.

The first three migrations below were previously applied and tested in
Development. All four Class Rep migrations are now applied to Production:
`20261204032954`, `20261204033426`, `20261204033747`, and `20261204040000`.
They were applied individually and their versions recorded; no blanket
`db push` was run.

The migrations
`supabase/migrations/20261204032954_class_rep_authorization.sql`,
`supabase/migrations/20261204033426_fix_class_rep_activation_attempt_lock.sql`,
and `supabase/migrations/20261204033747_fix_class_rep_join_class_id_ambiguity.sql`
add the server-authoritative class roster, hashed activation and handover
codes, Rep grants, and row-level access policies. Activation, joining, code
rotation, and handover run through authenticated Postgres functions. The
activation function locks the code row, rate-limits failed attempts per
authenticated student, and commits the class, membership, grant, and code
redemption in one transaction. Repeating an activation with the same account
and code returns the existing class instead of consuming another code.

The app also caches the authenticated student's class and membership data in
SQLite for its existing local-first screens. In production, class membership,
Rep authorization, join-code rotation, and handover are checked by Supabase.
The class management follow-up adds server-backed class units, schedules,
lesson history, unit and class announcements, enrollment exclusions, member
removal/leave, year promotion, and lecturer invitations. The app caches the
authorized server data in SQLite; authorization remains in Supabase RPCs and
RLS rather than trusting cached class roles.

The follow-up migration is
`supabase/migrations/20261204040000_class_rep_management.sql`. It deliberately
uses `class_units` instead of `public.units`, because Production already has a
legacy `public.units` table with an incompatible schema. It is now applied in
Production, and the legacy table was preserved unchanged.

Production's migration history still differs from the local migration folder:
older local class and lecturer migrations remain pending. Do not run
`supabase db push` until those historical differences are reconciled; it could
apply migrations outside the Class Rep scope. No production test classes,
members, or activation codes were created.

The Production lecturer RPC still uses its legacy text response and its access
codes are not recipient-bound. The app accepts that response for compatibility,
but the lecturer-auth redesign migrations were not included in this Class Rep
release. Production's anonymous lecturer-code validity check also remains
unchanged. Treat lecturer-auth hardening as a separate migration and release;
do not infer that lecturer-code recipient binding is active.

## Assigning an activation code

Create a root-level `.env.local` file (ignored by Git) with
`SUPABASE_PRODUCTION_URL` and `SUPABASE_PRODUCTION_SERVICE_ROLE_KEY`. The
repository's `.env` is tracked; never put the service-role key there, in the
mobile app, or in source control. Use this format, replacing the placeholder
with the Production service-role key:

```text
SUPABASE_PRODUCTION_URL=https://ezvkntmwibfenkadtrmx.supabase.co
SUPABASE_PRODUCTION_SERVICE_ROLE_KEY=your-production-service-role-key
```

With Node 20.6 or newer, run:

```text
npm run get:rep-code
```

The script generates a random code, stores only its SHA-256 hash in Supabase,
and prints the plaintext once after assignment. Deliver that code privately.
The function is only executable with the service-role key. Revoke an unused
code through the `revoke_class_rep_activation_code` service-role RPC.

After release approval, use the normal EAS update process documented in
`docs/EAS_BUILD_AND_UPDATES.md` to publish the app changes. Native changes are
not part of this feature.
