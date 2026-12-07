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
  v_window_started timestamptz;
  v_blocked_until timestamptz;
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

  SELECT attempt_row.window_started_at, attempt_row.blocked_until
    INTO v_window_started, v_blocked_until
    FROM private.class_rep_activation_attempts AS attempt_row
   WHERE attempt_row.user_id = actor_id
   FOR UPDATE;

  IF v_blocked_until IS NOT NULL AND v_blocked_until > now() THEN
    RETURN jsonb_build_object('status', 'rejected', 'message', 'Class Rep activation could not be completed.');
  END IF;

  IF v_window_started < now() - interval '15 minutes' THEN
    UPDATE private.class_rep_activation_attempts AS attempt_row
       SET attempts = 0, window_started_at = now(), blocked_until = NULL
     WHERE attempt_row.user_id = actor_id;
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
    UPDATE private.class_rep_activation_attempts AS attempt_row
       SET attempts = least(attempt_row.attempts + 1, 5),
           blocked_until = CASE
             WHEN attempt_row.attempts + 1 >= 5 THEN now() + interval '15 minutes'
             ELSE v_blocked_until
           END
     WHERE attempt_row.user_id = actor_id;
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
