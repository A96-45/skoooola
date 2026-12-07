ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS signup_role text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.profiles AS profile
   SET signup_role = app_role.role
  FROM public.app_user_roles AS app_role
 WHERE app_role.user_id = profile.id
   AND profile.signup_role IS DISTINCT FROM app_role.role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.profiles'::regclass
       AND conname = 'profiles_signup_role_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_signup_role_check
      CHECK (signup_role IS NULL OR signup_role IN ('student', 'lecturer'));
  END IF;
END;
$$;
