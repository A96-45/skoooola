DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_assigned_email_check'
  ) THEN
    IF EXISTS (
      SELECT 1
        FROM pg_constraint
       WHERE conrelid = 'public.lecturer_access_codes'::regclass
         AND conname = 'lecturer_access_codes_assigned_email_normalized'
    ) THEN
      ALTER TABLE public.lecturer_access_codes
        DROP CONSTRAINT lecturer_access_codes_assigned_email_normalized;
    END IF;

    ALTER TABLE public.lecturer_access_codes
      RENAME CONSTRAINT lecturer_access_codes_assigned_email_check
      TO lecturer_access_codes_assigned_email_normalized;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_claim_consistency'
  ) THEN
    IF EXISTS (
      SELECT 1
        FROM pg_constraint
       WHERE conrelid = 'public.lecturer_access_codes'::regclass
         AND conname = 'lecturer_access_codes_redeemed_consistency'
    ) THEN
      ALTER TABLE public.lecturer_access_codes
        DROP CONSTRAINT lecturer_access_codes_redeemed_consistency;
    END IF;

    ALTER TABLE public.lecturer_access_codes
      RENAME CONSTRAINT lecturer_access_codes_claim_consistency
      TO lecturer_access_codes_redeemed_consistency;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_claimed_by_key'
  ) AND NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.lecturer_access_codes'::regclass
       AND conname = 'lecturer_access_codes_redeemed_by_unique'
  ) THEN
    ALTER TABLE public.lecturer_access_codes
      RENAME CONSTRAINT lecturer_access_codes_claimed_by_key
      TO lecturer_access_codes_redeemed_by_unique;
  END IF;
END;
$$;
