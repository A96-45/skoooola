CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.app_user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('student', 'lecturer')),
  assigned_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lecturer_access_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz,
  redeemed_by uuid UNIQUE,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((redeemed_by IS NULL) = (redeemed_at IS NULL))
);

ALTER TABLE public.app_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_access_codes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'app_user_roles'
      AND policyname = 'Users can read their own role'
  ) THEN
    CREATE POLICY "Users can read their own role"
      ON public.app_user_roles
      FOR SELECT
      TO authenticated
      USING (user_id = (SELECT auth.uid()));
  END IF;
END;
$$;

REVOKE ALL ON public.app_user_roles FROM anon, authenticated;
GRANT SELECT ON public.app_user_roles TO authenticated;
REVOKE ALL ON public.lecturer_access_codes FROM anon, authenticated;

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

REVOKE ALL ON FUNCTION public.get_my_app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_student_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_lecturer_access_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_student_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_lecturer_access_code(text) TO authenticated;
