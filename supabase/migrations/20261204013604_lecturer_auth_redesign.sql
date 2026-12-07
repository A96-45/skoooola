CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE public.lecturer_access_codes
  ADD COLUMN IF NOT EXISTS assigned_email text,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'lecturer_access_codes'
       AND column_name = 'claimed_by'
  ) AND NOT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'lecturer_access_codes'
       AND column_name = 'redeemed_by'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      RENAME COLUMN claimed_by TO redeemed_by;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'lecturer_access_codes'
       AND column_name = 'claimed_at'
  ) AND NOT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'lecturer_access_codes'
       AND column_name = 'redeemed_at'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      RENAME COLUMN claimed_at TO redeemed_at;
  END IF;
END;
$$;

ALTER TABLE public.lecturer_access_codes
  ADD COLUMN IF NOT EXISTS redeemed_by uuid,
  ADD COLUMN IF NOT EXISTS redeemed_at timestamptz;

UPDATE public.lecturer_access_codes
   SET assigned_email = NULL
 WHERE assigned_email IS NOT NULL
   AND btrim(assigned_email) = '';

UPDATE public.lecturer_access_codes
   SET assigned_email = lower(btrim(assigned_email))
 WHERE assigned_email IS NOT NULL
   AND assigned_email IS DISTINCT FROM lower(btrim(assigned_email));

ALTER TABLE public.lecturer_access_codes
  ALTER COLUMN assigned_email DROP NOT NULL;

DO $$
DECLARE
  hash_type text;
  constraint_row record;
BEGIN
  SELECT data_type
    INTO hash_type
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'lecturer_access_codes'
     AND column_name = 'code_hash';

  IF hash_type IN ('text', 'character varying', 'character') THEN
    IF EXISTS (
      SELECT 1
        FROM public.lecturer_access_codes
       WHERE code_hash !~ '^[0-9A-Fa-f]{64}$'
    ) THEN
      RAISE EXCEPTION 'Lecturer access code hash data is not valid SHA-256 hex.';
    END IF;

    IF EXISTS (
      SELECT decode(lower(code_hash), 'hex')
        FROM public.lecturer_access_codes
       GROUP BY decode(lower(code_hash), 'hex')
      HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'Duplicate lecturer access code hashes prevent safe migration.';
    END IF;

    FOR constraint_row IN
      SELECT conname
        FROM pg_constraint
       WHERE conrelid = 'public.lecturer_access_codes'::regclass
         AND contype = 'c'
         AND pg_get_constraintdef(oid) ILIKE '%code_hash%'
    LOOP
      EXECUTE format(
        'ALTER TABLE public.lecturer_access_codes DROP CONSTRAINT %I',
        constraint_row.conname
      );
    END LOOP;

    ALTER TABLE public.lecturer_access_codes
      ALTER COLUMN code_hash TYPE bytea
      USING decode(lower(code_hash), 'hex');
  END IF;
END;
$$;

DO $$
DECLARE
  hash_attribute smallint;
  redeemed_attribute smallint;
  constraint_row record;
BEGIN
  SELECT attnum INTO hash_attribute
    FROM pg_attribute
   WHERE attrelid = 'public.lecturer_access_codes'::regclass
     AND attname = 'code_hash'
     AND NOT attisdropped;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND contype = 'u'
       AND conkey = ARRAY[hash_attribute]::smallint[]
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      ADD CONSTRAINT lecturer_access_codes_code_hash_unique UNIQUE (code_hash);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_hash_length'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      ADD CONSTRAINT lecturer_access_codes_hash_length
      CHECK (octet_length(code_hash) = 32);
  END IF;

  SELECT attnum INTO redeemed_attribute
    FROM pg_attribute
   WHERE attrelid = 'public.lecturer_access_codes'::regclass
     AND attname = 'redeemed_by'
     AND NOT attisdropped;

  FOR constraint_row IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND contype = 'f'
       AND conkey = ARRAY[redeemed_attribute]::smallint[]
  LOOP
    EXECUTE format(
      'ALTER TABLE public.lecturer_access_codes DROP CONSTRAINT %I',
      constraint_row.conname
    );
  END LOOP;

  ALTER TABLE public.lecturer_access_codes
    ADD CONSTRAINT lecturer_access_codes_redeemed_by_fkey
    FOREIGN KEY (redeemed_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND contype = 'u'
       AND conkey = ARRAY[redeemed_attribute]::smallint[]
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      ADD CONSTRAINT lecturer_access_codes_redeemed_by_unique UNIQUE (redeemed_by);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_redeemed_consistency'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      ADD CONSTRAINT lecturer_access_codes_redeemed_consistency
      CHECK ((redeemed_by IS NULL) = (redeemed_at IS NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_assigned_email_normalized'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      ADD CONSTRAINT lecturer_access_codes_assigned_email_normalized
      CHECK (
        assigned_email IS NULL
        OR assigned_email = lower(btrim(assigned_email))
      );
  END IF;
END;
$$;

DROP INDEX IF EXISTS public.lecturer_access_codes_one_active_per_email;
CREATE UNIQUE INDEX lecturer_access_codes_one_active_per_email
  ON public.lecturer_access_codes (assigned_email)
  WHERE assigned_email IS NOT NULL
    AND btrim(assigned_email) <> ''
    AND redeemed_at IS NULL
    AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS lecturer_access_codes_expiry_active_idx
  ON public.lecturer_access_codes (expires_at)
  WHERE redeemed_at IS NULL
    AND revoked_at IS NULL;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS private.lecturer_activation_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  blocked_until timestamptz
);

REVOKE ALL ON TABLE private.lecturer_activation_attempts
  FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.lecturer_access_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.lecturer_access_codes
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.app_user_roles
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE ON TABLE public.lecturer_access_codes TO service_role;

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
  actor_id uuid := auth.uid();
  current_role text;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  INSERT INTO public.app_user_roles (user_id, role)
  VALUES (actor_id, 'student')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT role
    INTO current_role
    FROM public.app_user_roles
   WHERE user_id = actor_id;

  IF current_role IS DISTINCT FROM 'student' THEN
    RAISE EXCEPTION 'This account is already assigned a different role.';
  END IF;

  RETURN current_role;
END;
$$;

DROP FUNCTION IF EXISTS public.redeem_lecturer_access_code(text);
CREATE FUNCTION public.redeem_lecturer_access_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_email text;
  current_role text;
  code_row public.lecturer_access_codes%ROWTYPE;
  attempt_count integer;
  window_started timestamptz;
  blocked_until timestamptz;
  submitted_hash bytea;
BEGIN
  IF actor_id IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'rejected',
      'message', 'Lecturer verification could not be completed. Check your code and try again.'
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(actor_id::text, 0));

  INSERT INTO private.lecturer_activation_attempts (user_id)
  VALUES (actor_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT attempts, window_started_at, blocked_until
    INTO attempt_count, window_started, blocked_until
    FROM private.lecturer_activation_attempts
   WHERE user_id = actor_id
   FOR UPDATE;

  IF blocked_until IS NOT NULL AND blocked_until > now() THEN
    RETURN jsonb_build_object(
      'status', 'rejected',
      'message', 'Lecturer verification could not be completed. Check your code and try again.'
    );
  END IF;

  IF window_started < now() - interval '15 minutes' THEN
    UPDATE private.lecturer_activation_attempts
       SET attempts = 0,
           window_started_at = now(),
           blocked_until = NULL
     WHERE user_id = actor_id;
    attempt_count := 0;
  END IF;

  SELECT lower(btrim(u.email))
    INTO actor_email
    FROM auth.users AS u
   WHERE u.id = actor_id
     AND u.email_confirmed_at IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM auth.identities AS i
        WHERE i.user_id = actor_id
          AND i.provider = 'google'
     );

  IF actor_email IS NULL THEN
    UPDATE private.lecturer_activation_attempts
       SET attempts = least(attempts + 1, 5),
           blocked_until = CASE
             WHEN attempts + 1 >= 5 THEN now() + interval '15 minutes'
             ELSE blocked_until
           END
     WHERE user_id = actor_id;
    RETURN jsonb_build_object(
      'status', 'rejected',
      'message', 'Lecturer verification could not be completed. Check your code and try again.'
    );
  END IF;

  SELECT role
    INTO current_role
    FROM public.app_user_roles
   WHERE user_id = actor_id;

  IF current_role = 'lecturer' THEN
    DELETE FROM private.lecturer_activation_attempts WHERE user_id = actor_id;
    RETURN jsonb_build_object('status', 'already_activated', 'role', 'lecturer');
  END IF;

  IF current_role IS NOT NULL THEN
    RETURN jsonb_build_object(
      'status', 'rejected',
      'message', 'Lecturer verification could not be completed. Check your code and try again.'
    );
  END IF;

  IF p_code IS NULL OR btrim(p_code) = '' THEN
    submitted_hash := NULL;
  ELSE
    submitted_hash := extensions.digest(lower(btrim(p_code)), 'sha256');
  END IF;

  IF submitted_hash IS NOT NULL THEN
    SELECT *
      INTO code_row
      FROM public.lecturer_access_codes
     WHERE code_hash = submitted_hash
     FOR UPDATE;
  END IF;

  IF submitted_hash IS NULL
     OR code_row.id IS NULL
     OR code_row.assigned_email IS DISTINCT FROM actor_email
     OR code_row.redeemed_by IS NOT NULL
     OR code_row.revoked_at IS NOT NULL
     OR (code_row.expires_at IS NOT NULL AND code_row.expires_at <= now()) THEN
    UPDATE private.lecturer_activation_attempts
       SET attempts = least(attempts + 1, 5),
           blocked_until = CASE
             WHEN attempts + 1 >= 5 THEN now() + interval '15 minutes'
             ELSE blocked_until
           END
     WHERE user_id = actor_id;
    RETURN jsonb_build_object(
      'status', 'rejected',
      'message', 'Lecturer verification could not be completed. Check your code and try again.'
    );
  END IF;

  INSERT INTO public.app_user_roles (user_id, role)
  VALUES (actor_id, 'lecturer');

  UPDATE public.lecturer_access_codes
     SET redeemed_by = actor_id,
         redeemed_at = now()
   WHERE id = code_row.id;

  UPDATE public.profiles
     SET signup_role = 'lecturer',
         updated_at = now()
   WHERE id = actor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lecturer profile could not be updated.';
  END IF;

  DELETE FROM private.lecturer_activation_attempts WHERE user_id = actor_id;
  RETURN jsonb_build_object('status', 'activated', 'role', 'lecturer');
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_verified_lecturer_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assigned_role text;
BEGIN
  SELECT role
    INTO assigned_role
    FROM public.app_user_roles
   WHERE user_id = NEW.id;

  IF NEW.signup_role = 'lecturer'
     AND assigned_role IS DISTINCT FROM 'lecturer' THEN
    RAISE EXCEPTION 'Lecturer verification is required.';
  END IF;

  IF assigned_role IS NOT NULL
     AND NEW.signup_role IS DISTINCT FROM assigned_role THEN
    RAISE EXCEPTION 'Profile role cannot differ from the verified account role.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_lecturer_access_code(
  p_code text,
  p_assigned_email text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  code_id uuid;
  normalized_email text := lower(btrim(p_assigned_email));
BEGIN
  IF current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Administrator access is required.';
  END IF;

  IF p_code IS NULL
     OR btrim(p_code) = ''
     OR normalized_email IS NULL
     OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
    RAISE EXCEPTION 'A valid code and lecturer email are required.';
  END IF;

  UPDATE public.lecturer_access_codes
     SET assigned_email = normalized_email
   WHERE code_hash = extensions.digest(lower(btrim(p_code)), 'sha256')
     AND redeemed_by IS NULL
     AND revoked_at IS NULL
     AND (expires_at IS NULL OR expires_at > now())
   RETURNING id INTO code_id;

  IF code_id IS NULL THEN
    RAISE EXCEPTION 'No unused, active lecturer code was found.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_app_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_student_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_lecturer_access_code(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_lecturer_access_code(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_verified_lecturer_profile_role()
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_my_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_student_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_lecturer_access_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_lecturer_access_code(text, text) TO service_role;
