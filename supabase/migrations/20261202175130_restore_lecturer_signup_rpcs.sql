CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.get_my_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role
  FROM public.app_user_roles
  WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.claim_student_role()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requesting_user uuid := auth.uid();
  assigned_role text;
BEGIN
  IF requesting_user IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  INSERT INTO public.app_user_roles (user_id, role)
  VALUES (requesting_user, 'student')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT role INTO assigned_role
  FROM public.app_user_roles
  WHERE user_id = requesting_user;

  IF assigned_role <> 'student' THEN
    RAISE EXCEPTION 'This account is already assigned a different role.';
  END IF;

  RETURN assigned_role;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_lecturer_access_code(p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requesting_user uuid := auth.uid();
  assigned_role text;
  redeemed_code_id uuid;
BEGIN
  IF requesting_user IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  SELECT role INTO assigned_role
  FROM public.app_user_roles
  WHERE user_id = requesting_user;

  IF assigned_role IS NOT NULL THEN
    IF assigned_role <> 'lecturer' THEN
      RAISE EXCEPTION 'This account is already assigned a different role.';
    END IF;
    RETURN assigned_role;
  END IF;

  IF nullif(trim(p_code), '') IS NULL THEN
    RAISE EXCEPTION 'A lecturer access code is required.';
  END IF;

  UPDATE public.lecturer_access_codes
  SET redeemed_by = requesting_user, redeemed_at = now()
  WHERE code_hash = extensions.digest(lower(trim(p_code)), 'sha256')
    AND redeemed_by IS NULL
    AND (expires_at IS NULL OR expires_at > now())
  RETURNING id INTO redeemed_code_id;

  IF redeemed_code_id IS NULL THEN
    RAISE EXCEPTION 'The lecturer access code could not be verified. Check that it is correct and has not expired.';
  END IF;

  INSERT INTO public.app_user_roles (user_id, role)
  VALUES (requesting_user, 'lecturer');

  RETURN 'lecturer';
END;
$$;

CREATE OR REPLACE FUNCTION public.check_lecturer_access_code(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF nullif(trim(p_code), '') IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.lecturer_access_codes
    WHERE code_hash = extensions.digest(lower(trim(p_code)), 'sha256')
      AND redeemed_by IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_student_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_lecturer_access_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_lecturer_access_code(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_my_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_student_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_lecturer_access_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_lecturer_access_code(text) TO anon, authenticated;
