# Google Sign-In and Lecturer Activation

## Authentication flow

The app starts Google OAuth for both roles. Supabase Auth is the source of the authenticated user and verified email; `AuthContext` is the sole OAuth callback processor.

- If `get_my_app_role()` returns `lecturer`, the app links the Supabase identity to the existing local SQLite lecturer and opens the lecturer workspace.
- If no role exists and Lecturer was selected, the app opens the blocking, blurred lecturer activation screen. The user must enter their one-time access code.
- If `get_my_app_role()` returns `student`, the app retains the existing student flow. A new student can claim only the student role through `claim_student_role()`.
- A different existing role is never overwritten. Lecturer screens are guarded by the server-confirmed local role.
- A lecturer's Skola account is global. University invitations and unit assignments remain separate.

OAuth returns to `skoooola://auth/callback`; `app.json` declares the app scheme and Android intent filter. Development Supabase Auth must allowlist this exact redirect URI. The Development project's redirect allowlist was empty when inspected, so add the URI in Supabase Dashboard → Authentication → URL Configuration before end-to-end OAuth testing. Configure and enable the Google provider there, and add Supabase's provider callback URL to the Google OAuth client.

## Database and code assignment

The tracked migrations `supabase/migrations/20261204013604_lecturer_auth_redesign.sql`, `supabase/migrations/20261204013824_lecturer_auth_constraints_cleanup.sql`, and `supabase/migrations/20261204014808_remove_lecturer_code_oracle.sql` are applied to **Skola Development** (`eqoezxwdafyctumzunqc`) only. They preserve existing code rows and their redemption history, make legacy codes without an assigned email unusable until explicitly assigned, store only SHA-256 hashes, and remove the obsolete public pre-OAuth code-check RPC. Do not apply them to Production (`ezvkntmwibfenkadtrmx`).

Generate unused codes with `node scripts/generate_lecturer_codes.mjs` (or `python scripts/generate_lecturer_codes.py`). Apply the generated hash-only SQL to Development, assign each intended code to the lecturer's email, then deliver that code privately:

1. Keep the generated plaintext CSV private; it is ignored by Git.
2. Set `SUPABASE_DEVELOPMENT_URL` and `SUPABASE_DEVELOPMENT_SERVICE_ROLE_KEY` in a trusted admin shell. Never put the service-role key in the mobile app or a checked-in environment file.
3. Run `node scripts/assign_lecturer_code.mjs` and enter the code and intended email when prompted. The script refuses any project other than Development and does not print either value.
4. Deliver the code to the matching lecturer through a private channel.

The service-role-only `assign_lecturer_access_code(p_code, p_assigned_email)` database function rejects redeemed, expired, revoked, or already assigned active codes. The authenticated `redeem_lecturer_access_code(p_code)` RPC derives the user ID and confirmed email from Supabase Auth, checks the Google identity, and atomically redeems the recipient-bound code and assigns the lecturer role. It rejects anonymous calls, mismatched recipients, expired/revoked/redeemed codes and rate-limits repeated attempts. Calling it for an already activated lecturer returns their existing lecturer status without consuming another code.

## Supabase environment selection

`app.config.js` selects Development for local, development and testing builds; Production is selected only for an EAS `production` profile or explicit `SKOOLA_ENV=production`. The app enforces the expected Supabase project host for each environment. Use the `SUPABASE_DEVELOPMENT_*` and `SUPABASE_PRODUCTION_*` variables in `.env`/EAS as appropriate. The app receives only a publishable key.

## Remaining provider setup

Google provider credentials and the Development redirect allowlist are external Supabase/Google Cloud settings and are not changed by the SQL migration. Verify both before testing Google sign-in. Development currently has no lecturer code rows or app-role records, so use a dedicated Development test account and a test code assigned to its Google email for full-flow testing.
