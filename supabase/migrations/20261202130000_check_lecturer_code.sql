-- Allows verifying a one-time lecturer code BEFORE opening Google OAuth,
-- without exposing the lecturer_access_codes table to clients.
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

REVOKE ALL ON FUNCTION public.check_lecturer_access_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_lecturer_access_code(text) TO anon, authenticated;
