CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  rep_name text NOT NULL DEFAULT 'Class Representative',
  join_code text NOT NULL UNIQUE,
  university text NOT NULL CHECK (length(btrim(university)) > 0),
  programme text NOT NULL CHECK (length(btrim(programme)) > 0),
  year text NOT NULL CHECK (length(btrim(year)) > 0),
  semester text NOT NULL CHECK (length(btrim(semester)) > 0),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  member_count integer NOT NULL DEFAULT 0 CHECK (member_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.class_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Student',
  reg_no text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'rep')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS class_members_one_rep_per_class
  ON public.class_members (class_id)
  WHERE role = 'rep';
CREATE INDEX IF NOT EXISTS class_members_user_class
  ON public.class_members (user_id, class_id);

CREATE TABLE IF NOT EXISTS public.rep_activation_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  revoked_at timestamptz,
  redeemed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  redeemed_at timestamptz,
  class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (redeemed_by IS NULL AND redeemed_at IS NULL AND class_id IS NULL)
    OR (redeemed_by IS NOT NULL AND redeemed_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.rep_handover_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  code_hash bytea NOT NULL UNIQUE,
  issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  revoked_at timestamptz,
  redeemed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((redeemed_by IS NULL) = (redeemed_at IS NULL))
);

CREATE TABLE IF NOT EXISTS public.rep_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activation_code_id uuid REFERENCES public.rep_activation_codes(id),
  handover_code_id uuid REFERENCES public.rep_handover_codes(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK ((activation_code_id IS NULL) <> (handover_code_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS rep_grants_one_active_rep_per_class
  ON public.rep_grants (class_id)
  WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS rep_grants_activation_code_once
  ON public.rep_grants (activation_code_id)
  WHERE activation_code_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS rep_grants_handover_code_once
  ON public.rep_grants (handover_code_id)
  WHERE handover_code_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS rep_grants_user_class_active
  ON public.rep_grants (user_id, class_id)
  WHERE revoked_at IS NULL;

CREATE OR REPLACE FUNCTION private.update_class_member_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.classes SET member_count = member_count + 1 WHERE id = NEW.class_id;
    RETURN NEW;
  END IF;

  UPDATE public.classes
     SET member_count = greatest(member_count - 1, 0)
   WHERE id = OLD.class_id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.update_class_member_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS class_member_count_insert ON public.class_members;
CREATE TRIGGER class_member_count_insert
  AFTER INSERT ON public.class_members
  FOR EACH ROW EXECUTE FUNCTION private.update_class_member_count();
DROP TRIGGER IF EXISTS class_member_count_delete ON public.class_members;
CREATE TRIGGER class_member_count_delete
  AFTER DELETE ON public.class_members
  FOR EACH ROW EXECUTE FUNCTION private.update_class_member_count();

CREATE TABLE IF NOT EXISTS private.class_rep_activation_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  blocked_until timestamptz
);

CREATE OR REPLACE FUNCTION public.is_class_rep(target_class uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.rep_grants AS rg
      JOIN public.class_members AS cm
        ON cm.class_id = rg.class_id
       AND cm.user_id = rg.user_id
       AND cm.role = 'rep'
     WHERE rg.class_id = target_class
       AND rg.user_id = auth.uid()
       AND rg.revoked_at IS NULL
  );
$$;

REVOKE ALL ON TABLE public.classes, public.class_members, public.rep_activation_codes,
  public.rep_handover_codes, public.rep_grants
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.classes, public.class_members, public.rep_grants TO authenticated;
REVOKE ALL ON TABLE private.class_rep_activation_attempts
  FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rep_activation_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rep_handover_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rep_grants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Class members read their classes" ON public.classes;
CREATE POLICY "Class members read their classes"
  ON public.classes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members AS cm
      WHERE cm.class_id = classes.id AND cm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Members and reps read class roster" ON public.class_members;
CREATE POLICY "Members and reps read class roster"
  ON public.class_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_class_rep(class_id)
  );

DROP POLICY IF EXISTS "Users read their own rep grants" ON public.rep_grants;
CREATE POLICY "Users read their own rep grants"
  ON public.rep_grants FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.assign_class_rep_activation_code(
  p_code text,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Administrator access is required.';
  END IF;

  IF p_code IS NULL OR length(btrim(p_code)) < 8 OR length(btrim(p_code)) > 256 THEN
    RAISE EXCEPTION 'A valid activation code is required.';
  END IF;

  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RAISE EXCEPTION 'The activation code expiry must be in the future.';
  END IF;

  INSERT INTO public.rep_activation_codes (code_hash, expires_at)
  VALUES (
    extensions.digest(lower(btrim(p_code)), 'sha256'),
    coalesce(p_expires_at, now() + interval '90 days')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_class_rep_activation_code(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Administrator access is required.';
  END IF;

  UPDATE public.rep_activation_codes
     SET revoked_at = now()
   WHERE code_hash = extensions.digest(lower(btrim(p_code)), 'sha256')
     AND redeemed_by IS NULL
     AND revoked_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_class_rep_activation_code(
  p_code text,
  p_course_name text,
  p_university text,
  p_year text,
  p_semester text,
  p_rep_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  code_row public.rep_activation_codes%ROWTYPE;
  attempt_count integer;
  window_started timestamptz;
  blocked_until timestamptz;
  submitted_hash bytea;
  created_class public.classes%ROWTYPE;
  created_class_id uuid;
  rep_label text;
  candidate_join_code text;
BEGIN
  IF actor_id IS NULL
     OR public.get_my_app_role() IS DISTINCT FROM 'student'
     OR p_code IS NULL
     OR length(btrim(p_code)) > 256
     OR length(btrim(coalesce(p_course_name, ''))) = 0
     OR length(btrim(coalesce(p_university, ''))) = 0
     OR length(btrim(coalesce(p_year, ''))) = 0
     OR length(btrim(coalesce(p_semester, ''))) = 0
     OR length(btrim(coalesce(p_course_name, ''))) > 120
     OR length(btrim(coalesce(p_university, ''))) > 120
     OR length(btrim(coalesce(p_year, ''))) > 40
     OR length(btrim(coalesce(p_semester, ''))) > 80
     OR length(btrim(coalesce(p_rep_name, ''))) > 120 THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Class Rep activation could not be completed.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(actor_id::text, 0));

  INSERT INTO private.class_rep_activation_attempts (user_id)
  VALUES (actor_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT attempts, window_started_at, blocked_until
    INTO attempt_count, window_started, blocked_until
    FROM private.class_rep_activation_attempts
   WHERE user_id = actor_id
   FOR UPDATE;

  IF blocked_until IS NOT NULL AND blocked_until > now() THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Class Rep activation could not be completed.');
  END IF;

  IF window_started < now() - interval '15 minutes' THEN
    UPDATE private.class_rep_activation_attempts
       SET attempts = 0, window_started_at = now(), blocked_until = NULL
     WHERE user_id = actor_id;
    attempt_count := 0;
  END IF;

  submitted_hash := extensions.digest(lower(btrim(p_code)), 'sha256');

  SELECT *
    INTO code_row
    FROM public.rep_activation_codes
   WHERE code_hash = submitted_hash
   FOR UPDATE;

  IF code_row.id IS NOT NULL AND code_row.redeemed_by = actor_id AND code_row.class_id IS NOT NULL THEN
    SELECT * INTO created_class
      FROM public.classes
     WHERE id = code_row.class_id;

    IF created_class.id IS NOT NULL AND public.is_class_rep(created_class.id) THEN
      DELETE FROM private.class_rep_activation_attempts WHERE user_id = actor_id;
      RETURN jsonb_build_object(
        'status', 'already_activated',
        'class_id', created_class.id,
        'name', created_class.name,
        'join_code', created_class.join_code,
        'rep_name', created_class.rep_name,
        'university', created_class.university,
        'programme', created_class.programme,
        'year', created_class.year,
        'semester', created_class.semester,
        'member_count', created_class.member_count
      );
    END IF;
  END IF;

  IF code_row.id IS NULL
     OR code_row.redeemed_by IS NOT NULL
     OR code_row.revoked_at IS NOT NULL
     OR code_row.expires_at <= now() THEN
    UPDATE private.class_rep_activation_attempts
       SET attempts = least(attempts + 1, 5),
           blocked_until = CASE
             WHEN attempts + 1 >= 5 THEN now() + interval '15 minutes'
             ELSE blocked_until
           END
     WHERE user_id = actor_id;
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Class Rep activation could not be completed.');
  END IF;

  rep_label := coalesce(nullif(btrim(p_rep_name), ''), 'Class Representative');

  LOOP
    candidate_join_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.classes WHERE join_code = candidate_join_code
    );
  END LOOP;

  INSERT INTO public.classes (
    name, rep_name, join_code, university, programme, year, semester, created_by
  )
  VALUES (
    btrim(p_course_name) || ' · ' || btrim(p_year),
    rep_label,
    candidate_join_code,
    btrim(p_university),
    btrim(p_course_name),
    btrim(p_year),
    btrim(p_semester),
    actor_id
  )
  RETURNING * INTO created_class;
  created_class_id := created_class.id;

  INSERT INTO public.rep_grants (class_id, user_id, activation_code_id)
  VALUES (created_class_id, actor_id, code_row.id);

  INSERT INTO public.class_members (class_id, user_id, display_name, role)
  VALUES (created_class_id, actor_id, rep_label, 'rep');

  SELECT * INTO created_class
    FROM public.classes AS class_row
   WHERE class_row.id = created_class_id;

  UPDATE public.rep_activation_codes
     SET redeemed_by = actor_id,
         redeemed_at = now(),
         class_id = created_class_id
   WHERE id = code_row.id;

  DELETE FROM private.class_rep_activation_attempts WHERE user_id = actor_id;
  RETURN jsonb_build_object(
    'status', 'activated',
    'class_id', created_class.id,
    'name', created_class.name,
    'join_code', created_class.join_code,
    'rep_name', created_class.rep_name,
    'university', created_class.university,
    'programme', created_class.programme,
    'year', created_class.year,
    'semester', created_class.semester,
    'member_count', created_class.member_count
  );
END;
$$;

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
  class_id uuid;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'student' THEN
    RAISE EXCEPTION 'A student account is required to join a class.';
  END IF;
  IF p_join_code IS NULL
     OR length(btrim(p_join_code)) > 40
     OR length(btrim(coalesce(p_display_name, ''))) > 120
     OR length(btrim(coalesce(p_reg_no, ''))) > 80 THEN
    RAISE EXCEPTION 'Class code is invalid, expired, or revoked.';
  END IF;

  SELECT id INTO class_id
    FROM public.classes
   WHERE upper(join_code) = upper(btrim(p_join_code))
   FOR UPDATE;

  IF class_id IS NULL THEN
    RAISE EXCEPTION 'Class code is invalid, expired, or revoked.';
  END IF;

  INSERT INTO public.class_members (class_id, user_id, display_name, reg_no, role)
  VALUES (
    class_id,
    actor_id,
    coalesce(nullif(btrim(p_display_name), ''), 'Student'),
    coalesce(btrim(p_reg_no), ''),
    'student'
  )
  ON CONFLICT (class_id, user_id) DO NOTHING;

  RETURN class_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_class_join_code(p_class_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  new_code text;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  PERFORM 1 FROM public.classes WHERE id = p_class_id FOR UPDATE;
  IF NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only the current Class Rep can rotate this class code.';
  END IF;

  LOOP
    new_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.classes WHERE join_code = new_code);
  END LOOP;

  UPDATE public.classes SET join_code = new_code WHERE id = p_class_id;
  RETURN new_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_class_rep_handover_code(p_class_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  handover_code text;
BEGIN
  IF actor_id IS NULL OR NOT public.is_class_rep(p_class_id) THEN
    RAISE EXCEPTION 'Only the current Class Rep can issue a handover code.';
  END IF;

  handover_code := 'REP-' || upper(encode(extensions.gen_random_bytes(8), 'hex'));
  INSERT INTO public.rep_handover_codes (class_id, code_hash, issued_by, expires_at)
  VALUES (
    p_class_id,
    extensions.digest(lower(btrim(handover_code)), 'sha256'),
    actor_id,
    now() + interval '7 days'
  );
  RETURN handover_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_class_rep_handover_code(
  p_class_id uuid,
  p_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  code_row public.rep_handover_codes%ROWTYPE;
  current_rep uuid;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'student' THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Rep handover could not be completed.');
  END IF;

  PERFORM 1 FROM public.classes WHERE id = p_class_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Rep handover could not be completed.');
  END IF;

  SELECT * INTO code_row
    FROM public.rep_handover_codes
   WHERE class_id = p_class_id
     AND code_hash = extensions.digest(lower(btrim(coalesce(p_code, ''))), 'sha256')
   FOR UPDATE;

  IF code_row.id IS NOT NULL
     AND code_row.redeemed_by = actor_id
     AND public.is_class_rep(p_class_id) THEN
    RETURN jsonb_build_object('status', 'already_transferred', 'class_id', p_class_id);
  END IF;

  SELECT rg.user_id INTO current_rep
    FROM public.rep_grants AS rg
   WHERE rg.class_id = p_class_id
     AND rg.revoked_at IS NULL
   FOR UPDATE;

  IF code_row.id IS NULL
     OR code_row.issued_by IS DISTINCT FROM current_rep
     OR code_row.redeemed_by IS NOT NULL
     OR code_row.revoked_at IS NOT NULL
     OR code_row.expires_at <= now()
     OR NOT EXISTS (
       SELECT 1 FROM public.class_members
        WHERE class_id = p_class_id AND user_id = actor_id AND role = 'student'
     ) THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Rep handover could not be completed.');
  END IF;

  UPDATE public.rep_handover_codes
     SET redeemed_by = actor_id, redeemed_at = now()
   WHERE id = code_row.id;

  UPDATE public.rep_grants
     SET revoked_at = now()
   WHERE class_id = p_class_id AND revoked_at IS NULL;

  UPDATE public.class_members
     SET role = 'student'
   WHERE class_id = p_class_id AND user_id = current_rep AND role = 'rep';

  UPDATE public.class_members
     SET role = 'rep'
   WHERE class_id = p_class_id AND user_id = actor_id AND role = 'student';

  UPDATE public.classes
     SET rep_name = (
       SELECT display_name FROM public.class_members
        WHERE class_id = p_class_id AND user_id = actor_id
     )
   WHERE id = p_class_id;

  INSERT INTO public.rep_grants (class_id, user_id, handover_code_id)
  VALUES (p_class_id, actor_id, code_row.id);

  RETURN jsonb_build_object('status', 'transferred', 'class_id', p_class_id);
END;
$$;

REVOKE ALL ON FUNCTION public.is_class_rep(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_class_rep_activation_code(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_class_rep_activation_code(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_class_rep_activation_code(text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rotate_class_join_code(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_class_rep_handover_code(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_class_rep_handover_code(uuid, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_class_rep(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_class_rep_activation_code(text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_class_rep_activation_code(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_class_rep_activation_code(text, text, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.join_class_by_code(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_class_by_code(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_class_join_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_class_rep_handover_code(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_class_rep_handover_code(uuid, text) TO authenticated;
