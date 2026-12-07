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
  v_class_id uuid;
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

  SELECT class_row.id INTO v_class_id
    FROM public.classes AS class_row
   WHERE upper(class_row.join_code) = upper(btrim(p_join_code))
   FOR UPDATE;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Class code is invalid, expired, or revoked.';
  END IF;

  INSERT INTO public.class_members (class_id, user_id, display_name, reg_no, role)
  VALUES (
    v_class_id,
    actor_id,
    coalesce(nullif(btrim(p_display_name), ''), 'Student'),
    coalesce(btrim(p_reg_no), ''),
    'student'
  )
  ON CONFLICT (class_id, user_id) DO NOTHING;

  RETURN v_class_id;
END;
$$;
