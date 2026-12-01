# Skola Auth & Anti-Fraud Class Rep Onboarding Specification

## 1. Entry Paths (Welcome Screen)
The welcome screen presents **only two** primary entry points:
- **Student Interface** (`role = 'student'`)
- **Lecturer Interface** (`role = 'lecturer'`)

All students sign up through the standard **Student** account creation flow (`BlockingAuthModal`) with zero extra prompts.

## 2. Single-Use Class Rep Activation in Student Settings (Anti-Fraud)
Once signed in as a Student, the student can open **Profile & Settings** → **Class Representative Registration**:
1. **Developer-issued single-use activation code** (`dev_code`)
2. **Course Name** (e.g. `BSc. Computer Science`)
3. **Year of Study** (`Year 1` – `Year 5`)

### Server & Client Enforcement (`claimRepGrant`)
1. Atomically verify `rep_grant_tokens.code = dev_code AND consumed_at IS NULL AND expires_at > NOW()`.
2. Mark `consumed_at = NOW()` and `consumed_by = user_id` in the same transaction so the code can **never** be reused.
3. Create the Rep's class (`classes` row) and insert `class_members (class_id, user_id, role = 'rep')` + `rep_grants (class_id, user_id)`.
4. On the client, mark `skola_rep_code_claimed = 'used'`, **blur and lock** the Class Rep Registration card, and reload into `/student/units` with elevated `Manage Class` privileges scoped strictly to their `class_id`.

## 3. Environment Separation (`development` vs `production`)
Controlled by `EXPO_PUBLIC_APP_ENV` in `config/env.ts`:
- **`development`** (default for local/Expo Go testing): Displays a **Testing Environment (Dev Only)** reset control in Student Settings so a single test device can clear `skola_rep_code_claimed` and re-test Rep activation.
- **`production`** (`EXPO_PUBLIC_APP_ENV=production`): Removes all developer reset controls and all demo code hints/placeholders from the UI.

## 4. Academic Year Progression & Rep Handover
- **Year Progression (`promoteClassYear`)**: Class Reps can advance their class (`Year 1` → `Year 2` → …) from `Manage Class` or `Profile`, updating the class period and notifying enrolled students.
- **Rep Handover (`redeemRepHandoverCode`)**: Transfers `class_members.role = 'rep'` to another student in the same `class_id`.

## 5. Lecturer Cross-University Account
Lecturers hold a single global account (`role = 'lecturer'`) and join individual units across universities only via accepted invitations (`unit_invitations` / `unit_staff`).
