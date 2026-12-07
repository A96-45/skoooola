ALTER TABLE public.class_members
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS left_at timestamptz,
  ADD COLUMN IF NOT EXISTS removed_at timestamptz,
  ADD COLUMN IF NOT EXISTS removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.class_members'::regclass
       AND conname = 'class_members_status_check'
  ) THEN
    ALTER TABLE public.class_members
      ADD CONSTRAINT class_members_status_check
      CHECK (status IN ('active', 'left', 'removed'));
  END IF;
END;
$$;

ALTER TABLE public.class_members
  DROP CONSTRAINT IF EXISTS class_members_class_id_user_id_key;
DROP INDEX IF EXISTS public.class_members_one_rep_per_class;
CREATE UNIQUE INDEX IF NOT EXISTS class_members_one_active_user_per_class
  ON public.class_members (class_id, user_id)
  WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS class_members_one_active_rep_per_class
  ON public.class_members (class_id)
  WHERE status = 'active' AND role = 'rep';

UPDATE public.classes AS class_row
   SET member_count = (
     SELECT count(*)::integer
       FROM public.class_members AS member_row
      WHERE member_row.class_id = class_row.id
        AND member_row.status = 'active'
   );

CREATE TABLE IF NOT EXISTS public.class_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  invited_email text,
  invite_status text NOT NULL DEFAULT 'unassigned'
    CHECK (invite_status IN ('accepted', 'pending', 'declined', 'unassigned')),
  enrolled_count integer NOT NULL DEFAULT 0 CHECK (enrolled_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS class_units_active_code_unique
  ON public.class_units (class_id, upper(code))
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS class_units_class_active
  ON public.class_units (class_id, created_at)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.class_unit_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (class_unit_id, user_id)
);

CREATE INDEX IF NOT EXISTS class_unit_enrollments_user_active
  ON public.class_unit_enrollments (user_id, class_unit_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.class_unit_exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  class_member_id uuid NOT NULL REFERENCES public.class_members(id) ON DELETE CASCADE,
  excluded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS class_unit_exclusions_one_active
  ON public.class_unit_exclusions (class_unit_id, class_member_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.class_unit_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  day text NOT NULL CHECK (day IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')),
  start_time time NOT NULL,
  end_time time NOT NULL,
  venue text NOT NULL,
  status text NOT NULL DEFAULT 'not_confirmed'
    CHECK (status IN ('online', 'physical', 'no_class', 'not_confirmed')),
  online_link text,
  status_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS class_unit_lessons_schedule
  ON public.class_unit_lessons (class_unit_id, day, start_time);

CREATE TABLE IF NOT EXISTS public.class_unit_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  author_name text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_unit_announcements_recent
  ON public.class_unit_announcements (class_unit_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.class_unit_lesson_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL,
  unit_code text NOT NULL,
  changed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  changed_by_name text NOT NULL,
  change_summary text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_unit_lesson_history_unit_recent
  ON public.class_unit_lesson_history (class_unit_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS public.class_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  author_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_announcements_recent
  ON public.class_announcements (class_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.class_unit_staff (
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (class_unit_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.class_unit_lecturer_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  invited_email text NOT NULL,
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  responded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS class_unit_invite_one_pending_email
  ON public.class_unit_lecturer_invites (class_unit_id, lower(invited_email))
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS class_unit_invites_email_status
  ON public.class_unit_lecturer_invites (lower(invited_email), status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.class_management_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS class_management_audit_recent
  ON public.class_management_audit (class_id, created_at DESC);

CREATE OR REPLACE FUNCTION private.update_class_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  affected_class_id uuid;
BEGIN
  affected_class_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.class_id ELSE NEW.class_id END;
  UPDATE public.classes AS class_row
     SET member_count = (
       SELECT count(*)::integer
         FROM public.class_members AS member_row
        WHERE member_row.class_id = affected_class_id
          AND member_row.status = 'active'
     )
   WHERE class_row.id = affected_class_id;

  IF TG_OP = 'UPDATE' AND OLD.class_id IS DISTINCT FROM NEW.class_id THEN
    UPDATE public.classes AS class_row
       SET member_count = (
         SELECT count(*)::integer
           FROM public.class_members AS member_row
          WHERE member_row.class_id = OLD.class_id
            AND member_row.status = 'active'
       )
     WHERE class_row.id = OLD.class_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.update_class_member_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS class_member_count_insert ON public.class_members;
DROP TRIGGER IF EXISTS class_member_count_delete ON public.class_members;
DROP TRIGGER IF EXISTS class_member_count_refresh ON public.class_members;
CREATE TRIGGER class_member_count_refresh
  AFTER INSERT OR DELETE OR UPDATE ON public.class_members
  FOR EACH ROW EXECUTE FUNCTION private.update_class_member_count();

CREATE OR REPLACE FUNCTION private.refresh_class_unit_enrolled_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  affected_unit_id uuid;
BEGIN
  affected_unit_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.class_unit_id ELSE NEW.class_unit_id END;
  UPDATE public.class_units AS unit_row
     SET enrolled_count = (
       SELECT count(*)::integer
         FROM public.class_unit_enrollments AS enrollment_row
        WHERE enrollment_row.class_unit_id = affected_unit_id
          AND enrollment_row.revoked_at IS NULL
     )
   WHERE unit_row.id = affected_unit_id;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.refresh_class_unit_enrolled_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS class_unit_enrollment_count_refresh ON public.class_unit_enrollments;
CREATE TRIGGER class_unit_enrollment_count_refresh
  AFTER INSERT OR DELETE OR UPDATE OF revoked_at, class_unit_id
  ON public.class_unit_enrollments
  FOR EACH ROW EXECUTE FUNCTION private.refresh_class_unit_enrolled_count();

CREATE OR REPLACE FUNCTION public.is_class_rep(target_class uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.rep_grants AS grant_row
      JOIN public.class_members AS member_row
        ON member_row.class_id = grant_row.class_id
       AND member_row.user_id = grant_row.user_id
       AND member_row.role = 'rep'
       AND member_row.status = 'active'
     WHERE grant_row.class_id = target_class
       AND grant_row.user_id = auth.uid()
       AND grant_row.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.is_class_rep(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_class_rep(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.is_class_unit_staff(target_unit uuid, target_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.class_unit_staff AS staff_row
     WHERE staff_row.class_unit_id = target_unit
       AND staff_row.user_id = target_user
       AND target_user = auth.uid()
       AND staff_row.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION private.is_class_unit_staff(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_class_unit_staff(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.is_class_unit_staff_for_class(target_class uuid, target_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.class_units AS unit_row
      JOIN public.class_unit_staff AS staff_row
        ON staff_row.class_unit_id = unit_row.id
     WHERE unit_row.class_id = target_class
       AND unit_row.archived_at IS NULL
       AND staff_row.user_id = target_user
       AND target_user = auth.uid()
       AND staff_row.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION private.is_class_unit_staff_for_class(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_class_unit_staff_for_class(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.is_class_unit_enrolled_member(
  target_class uuid,
  target_user uuid,
  target_member uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.class_units AS unit_row
      JOIN public.class_unit_staff AS staff_row
        ON staff_row.class_unit_id = unit_row.id
      JOIN public.class_unit_enrollments AS enrollment_row
        ON enrollment_row.class_unit_id = unit_row.id
     WHERE unit_row.class_id = target_class
       AND unit_row.archived_at IS NULL
       AND staff_row.user_id = target_user
       AND target_user = auth.uid()
       AND staff_row.revoked_at IS NULL
       AND enrollment_row.user_id = target_member
       AND enrollment_row.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION private.is_class_unit_enrolled_member(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_class_unit_enrolled_member(uuid, uuid, uuid) TO authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

REVOKE ALL ON TABLE public.class_units, public.class_unit_enrollments,
  public.class_unit_exclusions, public.class_unit_lessons,
  public.class_unit_lesson_history, public.class_unit_announcements,
  public.class_announcements,
  public.class_unit_staff, public.class_unit_lecturer_invites,
  public.class_management_audit
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.class_units, public.class_unit_lessons,
  public.class_unit_announcements, public.class_announcements TO authenticated;
GRANT SELECT ON TABLE public.class_unit_enrollments,
  public.class_unit_exclusions, public.class_unit_lesson_history,
  public.class_unit_staff, public.class_unit_lecturer_invites,
  public.class_management_audit TO authenticated;

ALTER TABLE public.class_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_lesson_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_lecturer_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_management_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read own classes" ON public.classes;
DROP POLICY IF EXISTS "Class members read their classes" ON public.classes;
CREATE POLICY "Active class members read their classes"
  ON public.classes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members AS member_row
       WHERE member_row.class_id = classes.id
         AND member_row.user_id = auth.uid()
         AND member_row.status = 'active'
    )
  );
DROP POLICY IF EXISTS "Assigned lecturers read their classes" ON public.classes;
CREATE POLICY "Assigned lecturers read their classes"
  ON public.classes FOR SELECT TO authenticated
  USING (
    private.is_class_unit_staff_for_class(classes.id, auth.uid())
    OR EXISTS (
      SELECT 1
        FROM public.class_units AS unit_row
        JOIN public.class_unit_lecturer_invites AS invite_row
          ON invite_row.class_unit_id = unit_row.id
       WHERE unit_row.class_id = classes.id
         AND lower(invite_row.invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
         AND invite_row.status = 'pending'
    )
  );

DROP POLICY IF EXISTS "Members read class_members" ON public.class_members;
DROP POLICY IF EXISTS "Members and reps read class roster" ON public.class_members;
CREATE POLICY "Active members and reps read class roster"
  ON public.class_members FOR SELECT TO authenticated
  USING (
    (user_id = auth.uid() AND status = 'active')
    OR public.is_class_rep(class_id)
    OR private.is_class_unit_enrolled_member(class_id, auth.uid(), user_id)
  );

DROP POLICY IF EXISTS "Class members read class units" ON public.class_units;
CREATE POLICY "Class members read class units"
  ON public.class_units FOR SELECT TO authenticated
  USING (
    archived_at IS NULL
    AND (
      EXISTS (
        SELECT 1 FROM public.class_members AS member_row
         WHERE member_row.class_id = class_units.class_id
           AND member_row.user_id = auth.uid()
           AND member_row.status = 'active'
      )
      OR private.is_class_unit_staff(class_units.id, auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.class_unit_lecturer_invites AS invite_row
         WHERE invite_row.class_unit_id = class_units.id
           AND lower(invite_row.invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
           AND invite_row.status = 'pending'
      )
    )
  );

DROP POLICY IF EXISTS "Users read their class unit enrollments" ON public.class_unit_enrollments;
CREATE POLICY "Users read their class unit enrollments"
  ON public.class_unit_enrollments FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR private.is_class_unit_staff(class_unit_enrollments.class_unit_id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.class_units AS unit_row
       WHERE unit_row.id = class_unit_enrollments.class_unit_id
         AND public.is_class_rep(unit_row.class_id)
    )
  );

DROP POLICY IF EXISTS "Reps read class unit exclusions" ON public.class_unit_exclusions;
CREATE POLICY "Reps read class unit exclusions"
  ON public.class_unit_exclusions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_units AS unit_row
       WHERE unit_row.id = class_unit_exclusions.class_unit_id
         AND public.is_class_rep(unit_row.class_id)
    )
  );

DROP POLICY IF EXISTS "Class members and assigned staff read lessons" ON public.class_unit_lessons;
CREATE POLICY "Class members and assigned staff read lessons"
  ON public.class_unit_lessons FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.class_units AS unit_row
        JOIN public.class_members AS member_row ON member_row.class_id = unit_row.class_id
       WHERE unit_row.id = class_unit_lessons.class_unit_id
         AND member_row.user_id = auth.uid()
         AND member_row.status = 'active'
    )
    OR private.is_class_unit_staff(class_unit_lessons.class_unit_id, auth.uid())
  );

DROP POLICY IF EXISTS "Enrolled users read unit announcements" ON public.class_unit_announcements;
CREATE POLICY "Enrolled users read unit announcements"
  ON public.class_unit_announcements FOR SELECT TO authenticated
  USING (
    private.is_class_unit_staff(class_unit_announcements.class_unit_id, auth.uid())
    OR EXISTS (
      SELECT 1
        FROM public.class_unit_enrollments AS enrollment_row
       WHERE enrollment_row.class_unit_id = class_unit_announcements.class_unit_id
         AND enrollment_row.user_id = auth.uid()
         AND enrollment_row.revoked_at IS NULL
    )
    OR EXISTS (
      SELECT 1
        FROM public.class_units AS unit_row
       WHERE unit_row.id = class_unit_announcements.class_unit_id
         AND public.is_class_rep(unit_row.class_id)
    )
  );

DROP POLICY IF EXISTS "Reps read timetable history" ON public.class_unit_lesson_history;
CREATE POLICY "Reps read timetable history"
  ON public.class_unit_lesson_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_units AS unit_row
       WHERE unit_row.id = class_unit_lesson_history.class_unit_id
         AND public.is_class_rep(unit_row.class_id)
    )
  );

DROP POLICY IF EXISTS "Class members read class announcements" ON public.class_announcements;
CREATE POLICY "Class members read class announcements"
  ON public.class_announcements FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members AS member_row
       WHERE member_row.class_id = class_announcements.class_id
         AND member_row.user_id = auth.uid()
         AND member_row.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Users read their class unit staff assignments" ON public.class_unit_staff;
CREATE POLICY "Users read their class unit staff assignments"
  ON public.class_unit_staff FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.class_units AS unit_row
       WHERE unit_row.id = class_unit_staff.class_unit_id
         AND public.is_class_rep(unit_row.class_id)
    )
  );

DROP POLICY IF EXISTS "Lecturers read their class unit invitations" ON public.class_unit_lecturer_invites;
CREATE POLICY "Lecturers read their class unit invitations"
  ON public.class_unit_lecturer_invites FOR SELECT TO authenticated
  USING (
    invited_by = auth.uid()
    OR lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

DROP POLICY IF EXISTS "Reps read class management audit" ON public.class_management_audit;
CREATE POLICY "Reps read class management audit"
  ON public.class_management_audit FOR SELECT TO authenticated
  USING (public.is_class_rep(class_id));

CREATE TABLE IF NOT EXISTS private.class_join_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  blocked_until timestamptz
);
REVOKE ALL ON TABLE private.class_join_attempts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.join_class_by_code(
  p_join_code text,
  p_display_name text DEFAULT 'Student',
  p_reg_no text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  v_attempts integer;
  v_window_started timestamptz;
  v_blocked_until timestamptz;
  v_class_id uuid;
  v_member_id uuid;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'student' THEN
    RAISE EXCEPTION 'A student account is required to join a class.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(actor_id::text, 1));
  INSERT INTO private.class_join_attempts (user_id)
  VALUES (actor_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT attempt_row.attempts, attempt_row.window_started_at, attempt_row.blocked_until
    INTO v_attempts, v_window_started, v_blocked_until
    FROM private.class_join_attempts AS attempt_row
   WHERE attempt_row.user_id = actor_id
   FOR UPDATE;

  IF v_blocked_until IS NOT NULL AND v_blocked_until > now() THEN
    RAISE EXCEPTION 'Class code is invalid or unavailable. Try again later.';
  END IF;
  IF v_window_started < now() - interval '15 minutes' THEN
    UPDATE private.class_join_attempts AS attempt_row
       SET attempts = 0, window_started_at = now(), blocked_until = NULL
     WHERE attempt_row.user_id = actor_id;
    v_attempts := 0;
  END IF;

  IF p_join_code IS NULL OR length(btrim(p_join_code)) > 40
     OR length(btrim(coalesce(p_display_name, ''))) > 120
     OR length(btrim(coalesce(p_reg_no, ''))) > 80 THEN
    v_class_id := NULL;
  ELSE
    SELECT class_row.id
      INTO v_class_id
      FROM public.classes AS class_row
     WHERE upper(class_row.join_code) = upper(btrim(p_join_code))
     FOR UPDATE;
  END IF;

  IF v_class_id IS NULL THEN
    UPDATE private.class_join_attempts AS attempt_row
       SET attempts = least(attempt_row.attempts + 1, 5),
           blocked_until = CASE
             WHEN attempt_row.attempts + 1 >= 5 THEN now() + interval '15 minutes'
             ELSE attempt_row.blocked_until
           END
     WHERE attempt_row.user_id = actor_id;
    RAISE EXCEPTION 'Class code is invalid or unavailable.';
  END IF;

  SELECT member_row.id
    INTO v_member_id
    FROM public.class_members AS member_row
   WHERE member_row.class_id = v_class_id
     AND member_row.user_id = actor_id
   ORDER BY member_row.joined_at DESC
   LIMIT 1
   FOR UPDATE;

  IF v_member_id IS NULL THEN
    INSERT INTO public.class_members (
      class_id, user_id, display_name, reg_no, role, status
    )
    VALUES (
      v_class_id,
      actor_id,
      coalesce(nullif(btrim(p_display_name), ''), 'Student'),
      coalesce(btrim(p_reg_no), ''),
      'student',
      'active'
    )
    RETURNING id INTO v_member_id;
  ELSE
    UPDATE public.class_members AS member_row
       SET display_name = coalesce(nullif(btrim(p_display_name), ''), 'Student'),
           reg_no = coalesce(btrim(p_reg_no), ''),
           role = CASE WHEN member_row.role = 'rep' THEN 'rep' ELSE 'student' END,
           status = 'active',
           left_at = NULL,
           removed_at = NULL,
           removed_by = NULL,
           joined_at = now()
     WHERE member_row.id = v_member_id;
  END IF;

  INSERT INTO public.class_unit_enrollments (class_unit_id, user_id, revoked_at)
  SELECT unit_row.id, actor_id, NULL
    FROM public.class_units AS unit_row
   WHERE unit_row.class_id = v_class_id
     AND unit_row.archived_at IS NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.class_unit_exclusions AS exclusion_row
        WHERE exclusion_row.class_unit_id = unit_row.id
          AND exclusion_row.class_member_id = v_member_id
          AND exclusion_row.revoked_at IS NULL
     )
  ON CONFLICT (class_unit_id, user_id)
  DO UPDATE SET revoked_at = NULL, enrolled_at = now();

  DELETE FROM private.class_join_attempts AS attempt_row
   WHERE attempt_row.user_id = actor_id;
  RETURN v_class_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_class_unit_with_schedule_and_invite(
  p_class_id uuid,
  p_code text,
  p_title text,
  p_description text,
  p_day text,
  p_start_time text,
  p_end_time text,
  p_venue text,
  p_lecturer_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_name text;
  v_class public.classes%ROWTYPE;
  created_unit public.class_units%ROWTYPE;
  created_lesson_id uuid;
  invite_id uuid;
  email_value text := nullif(lower(btrim(coalesce(p_lecturer_email, ''))), '');
  has_schedule boolean;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only the current Class Rep can manage this class.';
  END IF;
  IF length(btrim(coalesce(p_code, ''))) = 0 OR length(btrim(coalesce(p_code, ''))) > 32
     OR length(btrim(coalesce(p_title, ''))) = 0 OR length(btrim(coalesce(p_title, ''))) > 160
     OR length(btrim(coalesce(p_description, ''))) > 2000 THEN
    RAISE EXCEPTION 'Unit code and title are required.';
  END IF;
  IF email_value IS NOT NULL
     AND email_value !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid lecturer email.';
  END IF;

  has_schedule := length(btrim(coalesce(p_day, ''))) > 0
    OR length(btrim(coalesce(p_start_time, ''))) > 0
    OR length(btrim(coalesce(p_end_time, ''))) > 0
    OR length(btrim(coalesce(p_venue, ''))) > 0;
  IF has_schedule AND (
    p_day NOT IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')
    OR coalesce(p_start_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR coalesce(p_end_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR length(btrim(coalesce(p_venue, ''))) = 0
  ) THEN
    RAISE EXCEPTION 'Enter a valid day, start time, end time, and venue.';
  END IF;
  IF has_schedule AND p_start_time::time >= p_end_time::time THEN
    RAISE EXCEPTION 'The lesson end time must be after its start time.';
  END IF;

  SELECT class_record.* INTO v_class
    FROM public.classes AS class_record
   WHERE class_record.id = p_class_id
   FOR UPDATE;
  SELECT coalesce(member_row.display_name, 'Class Representative')
    INTO actor_name
    FROM public.class_members AS member_row
   WHERE member_row.class_id = p_class_id
     AND member_row.user_id = actor_id
     AND member_row.role = 'rep'
     AND member_row.status = 'active';

  INSERT INTO public.class_units (
    class_id, code, title, description, invited_email, invite_status
  )
  VALUES (
    p_class_id, upper(btrim(p_code)), btrim(p_title), btrim(coalesce(p_description, '')),
    email_value, CASE WHEN email_value IS NULL THEN 'unassigned' ELSE 'pending' END
  )
  RETURNING * INTO created_unit;

  INSERT INTO public.class_unit_enrollments (class_unit_id, user_id)
  SELECT created_unit.id, member_row.user_id
    FROM public.class_members AS member_row
   WHERE member_row.class_id = p_class_id
     AND member_row.status = 'active'
     AND NOT EXISTS (
       SELECT 1
         FROM public.class_unit_exclusions AS exclusion_row
        WHERE exclusion_row.class_member_id = member_row.id
          AND exclusion_row.class_unit_id = created_unit.id
          AND exclusion_row.revoked_at IS NULL
     )
  ON CONFLICT (class_unit_id, user_id) DO NOTHING;

  IF has_schedule THEN
    INSERT INTO public.class_unit_lessons (
      class_unit_id, day, start_time, end_time, venue
    )
    VALUES (
      created_unit.id, p_day, p_start_time::time, p_end_time::time, btrim(p_venue)
    )
    RETURNING id INTO created_lesson_id;

    INSERT INTO public.class_unit_lesson_history (
      class_unit_id, lesson_id, unit_code, changed_by, changed_by_name, change_summary
    )
    VALUES (
      created_unit.id, created_lesson_id, created_unit.code, actor_id,
      coalesce(nullif(actor_name, ''), v_class.rep_name),
      format('Added %s %s–%s in %s', p_day, p_start_time, p_end_time, btrim(p_venue))
    );
  END IF;

  IF email_value IS NOT NULL THEN
    INSERT INTO public.class_unit_lecturer_invites (
      class_unit_id, invited_email, invited_by
    )
    VALUES (created_unit.id, email_value, actor_id)
    RETURNING id INTO invite_id;
  END IF;

  INSERT INTO public.class_management_audit (class_id, actor_id, action, details)
  VALUES (
    p_class_id, actor_id, 'unit_created',
    jsonb_build_object('unit_id', created_unit.id, 'unit_code', created_unit.code)
  );

  RETURN jsonb_build_object(
    'unit_id', created_unit.id,
    'invite_id', invite_id,
    'class_id', p_class_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_class_unit_exclusion(
  p_class_id uuid,
  p_member_id uuid,
  p_class_unit_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  member_user_id uuid;
  exclusion_id uuid;
  now_excluded boolean;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only this class’s Rep can change unit enrollment.';
  END IF;

  SELECT member_row.user_id
    INTO member_user_id
    FROM public.class_members AS member_row
    JOIN public.class_units AS unit_row
      ON unit_row.class_id = member_row.class_id
     AND unit_row.id = p_class_unit_id
   WHERE member_row.id = p_member_id
     AND member_row.class_id = p_class_id
     AND member_row.status = 'active'
     AND unit_row.archived_at IS NULL
   FOR UPDATE OF member_row;
  IF member_user_id IS NULL THEN
    RAISE EXCEPTION 'Class member or unit was not found.';
  END IF;

  SELECT exclusion_row.id
    INTO exclusion_id
    FROM public.class_unit_exclusions AS exclusion_row
   WHERE exclusion_row.class_unit_id = p_class_unit_id
     AND exclusion_row.class_member_id = p_member_id
     AND exclusion_row.revoked_at IS NULL
   FOR UPDATE;

  IF exclusion_id IS NULL THEN
    INSERT INTO public.class_unit_exclusions (
      class_unit_id, class_member_id, excluded_by
    )
    VALUES (p_class_unit_id, p_member_id, actor_id);
    UPDATE public.class_unit_enrollments AS enrollment_row
       SET revoked_at = now()
     WHERE enrollment_row.class_unit_id = p_class_unit_id
       AND enrollment_row.user_id = member_user_id
       AND enrollment_row.revoked_at IS NULL;
    now_excluded := true;
  ELSE
    UPDATE public.class_unit_exclusions AS exclusion_row
       SET revoked_at = now()
     WHERE exclusion_row.id = exclusion_id;
    INSERT INTO public.class_unit_enrollments (class_unit_id, user_id, revoked_at)
    VALUES (p_class_unit_id, member_user_id, NULL)
    ON CONFLICT (class_unit_id, user_id)
    DO UPDATE SET revoked_at = NULL, enrolled_at = now();
    now_excluded := false;
  END IF;

  INSERT INTO public.class_management_audit (
    class_id, actor_id, action, target_user_id, details
  )
  VALUES (
    p_class_id, actor_id, 'unit_exclusion_changed', member_user_id,
    jsonb_build_object('unit_id', p_class_unit_id, 'excluded', now_excluded)
  );
  RETURN now_excluded;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_class_member(
  p_class_id uuid,
  p_member_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  target_user_id uuid;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only this class’s Rep can remove members.';
  END IF;

  SELECT member_row.user_id
    INTO target_user_id
    FROM public.class_members AS member_row
   WHERE member_row.id = p_member_id
     AND member_row.class_id = p_class_id
     AND member_row.status = 'active'
   FOR UPDATE;
  IF target_user_id IS NULL OR target_user_id = actor_id THEN
    RAISE EXCEPTION 'The class member could not be removed.';
  END IF;

  UPDATE public.class_members AS member_row
     SET status = 'removed',
         role = 'student',
         removed_at = now(),
         removed_by = actor_id
   WHERE member_row.id = p_member_id;
  UPDATE public.class_unit_enrollments AS enrollment_row
     SET revoked_at = now()
   WHERE enrollment_row.user_id = target_user_id
     AND enrollment_row.revoked_at IS NULL
     AND EXISTS (
       SELECT 1 FROM public.class_units AS unit_row
        WHERE unit_row.id = enrollment_row.class_unit_id
          AND unit_row.class_id = p_class_id
     );

  INSERT INTO public.class_management_audit (
    class_id, actor_id, action, target_user_id
  )
  VALUES (p_class_id, actor_id, 'member_removed', target_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_class(p_class_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  member_id uuid;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'student' THEN
    RAISE EXCEPTION 'A student account is required.';
  END IF;
  SELECT member_row.id
    INTO member_id
    FROM public.class_members AS member_row
   WHERE member_row.class_id = p_class_id
     AND member_row.user_id = actor_id
     AND member_row.status = 'active'
   FOR UPDATE;
  IF member_id IS NULL THEN
    RAISE EXCEPTION 'Class membership was not found.';
  END IF;
  IF public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Transfer Class Rep authority before leaving this class.';
  END IF;

  UPDATE public.class_members AS member_row
     SET status = 'left', left_at = now()
   WHERE member_row.id = member_id;
  UPDATE public.class_unit_enrollments AS enrollment_row
     SET revoked_at = now()
   WHERE enrollment_row.user_id = actor_id
     AND enrollment_row.revoked_at IS NULL
     AND EXISTS (
       SELECT 1 FROM public.class_units AS unit_row
        WHERE unit_row.id = enrollment_row.class_unit_id
          AND unit_row.class_id = p_class_id
     );

  INSERT INTO public.class_management_audit (class_id, actor_id, action)
  VALUES (p_class_id, actor_id, 'member_left');
END;
$$;

CREATE OR REPLACE FUNCTION public.promote_class_year(p_class_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  current_year text;
  year_number integer;
  next_year text;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only this class’s Rep can promote the class.');
  END IF;
  SELECT class_row.year INTO current_year
    FROM public.classes AS class_row
   WHERE class_row.id = p_class_id
   FOR UPDATE;
  year_number := nullif(substring(current_year FROM '[0-9]+'), '')::integer;
  IF year_number IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'The current academic year cannot be advanced automatically.');
  END IF;
  next_year := regexp_replace(current_year, '[0-9]+', (year_number + 1)::text);

  UPDATE public.classes AS class_row
     SET year = next_year
   WHERE class_row.id = p_class_id;
  INSERT INTO public.class_management_audit (class_id, actor_id, action, details)
  VALUES (p_class_id, actor_id, 'year_promoted', jsonb_build_object('from', current_year, 'to', next_year));
  RETURN jsonb_build_object('success', true, 'new_year', next_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.post_class_announcement(
  p_class_id uuid,
  p_title text,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  author_label text;
  announcement_id uuid;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only this class’s Rep can post an announcement.';
  END IF;
  IF length(btrim(coalesce(p_title, ''))) = 0 OR length(btrim(p_title)) > 160
     OR length(btrim(coalesce(p_body, ''))) = 0 OR length(btrim(p_body)) > 4000 THEN
    RAISE EXCEPTION 'Enter an announcement title and message.';
  END IF;

  SELECT member_row.display_name INTO author_label
    FROM public.class_members AS member_row
   WHERE member_row.class_id = p_class_id
     AND member_row.user_id = actor_id
     AND member_row.status = 'active'
     AND member_row.role = 'rep';
  INSERT INTO public.class_announcements (
    class_id, title, body, author_id, author_name
  )
  VALUES (p_class_id, btrim(p_title), btrim(p_body), actor_id, coalesce(author_label, 'Class Representative'))
  RETURNING id INTO announcement_id;

  INSERT INTO public.class_management_audit (class_id, actor_id, action, details)
  VALUES (
    p_class_id, actor_id, 'announcement_posted',
    jsonb_build_object('announcement_id', announcement_id)
  );
  RETURN announcement_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_class_unit_lesson(
  p_class_unit_id uuid,
  p_lesson_id uuid,
  p_day text,
  p_start_time text,
  p_end_time text,
  p_venue text,
  p_status text,
  p_online_link text DEFAULT NULL,
  p_status_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_name text;
  unit_row public.class_units%ROWTYPE;
  lesson_row public.class_unit_lessons%ROWTYPE;
BEGIN
  IF actor_id IS NULL
     OR public.get_my_app_role() IS DISTINCT FROM 'lecturer'
     OR NOT private.is_class_unit_staff(p_class_unit_id, actor_id) THEN
    RAISE EXCEPTION 'Only the assigned lecturer can update this unit timetable.';
  END IF;
  IF p_day NOT IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')
     OR coalesce(p_start_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR coalesce(p_end_time, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR length(btrim(coalesce(p_venue, ''))) = 0
     OR p_status NOT IN ('online', 'physical', 'no_class', 'not_confirmed')
     OR p_start_time::time >= p_end_time::time THEN
    RAISE EXCEPTION 'Enter a valid lesson schedule and status.';
  END IF;
  SELECT unit_record.* INTO unit_row
    FROM public.class_units AS unit_record
   WHERE unit_record.id = p_class_unit_id
     AND unit_record.archived_at IS NULL
   FOR UPDATE;
  IF unit_row.id IS NULL THEN
    RAISE EXCEPTION 'The assigned unit could not be found.';
  END IF;
  SELECT lesson_record.* INTO lesson_row
    FROM public.class_unit_lessons AS lesson_record
   WHERE lesson_record.id = p_lesson_id
     AND lesson_record.class_unit_id = p_class_unit_id
   FOR UPDATE;
  IF lesson_row.id IS NULL THEN
    RAISE EXCEPTION 'The lesson could not be found in this unit.';
  END IF;
  SELECT coalesce(auth_user.raw_user_meta_data ->> 'name', auth_user.email, 'Lecturer')
    INTO actor_name
    FROM auth.users AS auth_user
   WHERE auth_user.id = actor_id;

  UPDATE public.class_unit_lessons AS lesson_update
     SET day = p_day,
         start_time = p_start_time::time,
         end_time = p_end_time::time,
         venue = btrim(p_venue),
         status = p_status,
         online_link = nullif(btrim(coalesce(p_online_link, '')), ''),
         status_note = nullif(btrim(coalesce(p_status_note, '')), ''),
         updated_at = now()
   WHERE lesson_update.id = p_lesson_id;

  INSERT INTO public.class_unit_lesson_history (
    class_unit_id, lesson_id, unit_code, changed_by, changed_by_name,
    change_summary
  )
  VALUES (
    p_class_unit_id, p_lesson_id, unit_row.code, actor_id, actor_name,
    format('Updated %s %s (%s)', p_day, p_start_time, upper(p_status))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.post_class_unit_announcement(
  p_class_unit_id uuid,
  p_title text,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_name text;
  announcement_id uuid;
BEGIN
  IF actor_id IS NULL
     OR public.get_my_app_role() IS DISTINCT FROM 'lecturer'
     OR NOT private.is_class_unit_staff(p_class_unit_id, actor_id) THEN
    RAISE EXCEPTION 'Only the assigned lecturer can post to this unit.';
  END IF;
  IF length(btrim(coalesce(p_title, ''))) = 0 OR length(btrim(p_title)) > 160
     OR length(btrim(coalesce(p_body, ''))) = 0 OR length(btrim(p_body)) > 4000 THEN
    RAISE EXCEPTION 'Enter an announcement title and message.';
  END IF;
  SELECT coalesce(auth_user.raw_user_meta_data ->> 'name', auth_user.email, 'Lecturer')
    INTO actor_name
    FROM auth.users AS auth_user
   WHERE auth_user.id = actor_id;
  INSERT INTO public.class_unit_announcements (
    class_unit_id, author_id, author_name, title, body
  )
  VALUES (
    p_class_unit_id, actor_id, actor_name, btrim(p_title), btrim(p_body)
  )
  RETURNING id INTO announcement_id;
  RETURN announcement_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_class_unit_invite(
  p_invite_id uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  trusted_email text;
  v_invite public.class_unit_lecturer_invites%ROWTYPE;
  class_id_value uuid;
  unit_id_value uuid;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'lecturer' THEN
    RAISE EXCEPTION 'Sign in with a lecturer account.';
  END IF;
  SELECT lower(btrim(auth_user.email))
    INTO trusted_email
    FROM auth.users AS auth_user
   WHERE auth_user.id = actor_id
     AND auth_user.email_confirmed_at IS NOT NULL;
  IF trusted_email IS NULL THEN
    RAISE EXCEPTION 'A confirmed lecturer email is required.';
  END IF;

  SELECT invite_record.* INTO v_invite
    FROM public.class_unit_lecturer_invites AS invite_record
   WHERE invite_record.id = p_invite_id
     AND invite_record.status = 'pending'
     AND lower(invite_record.invited_email) = trusted_email
   FOR UPDATE;
  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'This invitation is not available to the signed-in lecturer.';
  END IF;

  UPDATE public.class_unit_lecturer_invites AS invite_update
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
         responded_by = actor_id,
         responded_at = now()
   WHERE invite_update.id = p_invite_id;
  unit_id_value := v_invite.class_unit_id;
  SELECT unit_row.class_id INTO class_id_value
    FROM public.class_units AS unit_row
   WHERE unit_row.id = unit_id_value;

  IF p_accept THEN
    INSERT INTO public.class_unit_staff (class_unit_id, user_id, revoked_at)
    VALUES (unit_id_value, actor_id, NULL)
    ON CONFLICT (class_unit_id, user_id)
    DO UPDATE SET assigned_at = now(), revoked_at = NULL;
  END IF;
  UPDATE public.class_units AS unit_row
     SET invite_status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END
   WHERE unit_row.id = unit_id_value;

  RETURN jsonb_build_object(
    'status', CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
    'class_id', class_id_value,
    'unit_id', unit_id_value
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_class_by_code(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_class_unit_with_schedule_and_invite(uuid, text, text, text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.toggle_class_unit_exclusion(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_class_member(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_class(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_class_year(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_class_announcement(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_class_unit_lesson(uuid, uuid, text, text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_class_unit_announcement(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_to_class_unit_invite(uuid, boolean) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.join_class_by_code(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_class_unit_with_schedule_and_invite(uuid, text, text, text, text, text, text, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_class_unit_exclusion(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_class_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_class(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_class_year(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_class_announcement(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_class_unit_lesson(uuid, uuid, text, text, text, text, text, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_class_unit_announcement(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_class_unit_invite(uuid, boolean) TO authenticated;
