# Alerts Screen – Backend Spec (Student & Lecturer)

## Supabase Endpoints / Realtime
- `fetchAlerts()` (Student) – Reads `notifications` for `auth.uid()` including lesson status changes, class-wide announcements from reps, unit announcements, assignments, group allocations, and assessment reminders.
- `fetchLecturerAlerts()` (Lecturer) – Reads pending `unit_lecturer_invites`, lesson updates, and submission/grading reminders.
- `markAlertRead(alertId)` – Updates `notifications.read_at` for `auth.uid()`.
- **Supabase Realtime** – Subscribe to `notifications` inserts filtered by `recipient_id = auth.uid()` (simulated by `services/realtimeMock.ts`).

## Data Models
- `notifications` (`id`, `recipient_id`, `unit_id`, `type`, `title`, `body`, `destination_path`, `dedup_key`, `created_at`, `read_at`).

## Supabase RLS Policies
- Users can read/update only rows where `recipient_id = auth.uid()`.
- Notification deep links recheck `unit_enrollments` / `unit_staff` on destination load.

## Frontend Screens
- `app/student/alerts.tsx`
- `app/lecturer/alerts.tsx`
