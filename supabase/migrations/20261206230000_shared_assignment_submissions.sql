CREATE TABLE IF NOT EXISTS public.class_unit_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL,
  assignment_title text NOT NULL,
  submitter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id text,
  student_or_group_name text NOT NULL,
  member_user_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  member_names text[] NOT NULL DEFAULT ARRAY[]::text[],
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
  content_note text NOT NULL DEFAULT '',
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  grade text,
  feedback text NOT NULL DEFAULT '',
  released_at timestamptz,
  idempotency_key text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS class_unit_submissions_unit_recent
  ON public.class_unit_submissions(class_unit_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS class_unit_submissions_assignment_recent
  ON public.class_unit_submissions(assignment_id, submitted_at DESC);

ALTER TABLE public.class_unit_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_submissions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.class_unit_submissions TO authenticated;

DROP POLICY IF EXISTS "Unit participants read permitted submissions" ON public.class_unit_submissions;
CREATE POLICY "Unit participants read permitted submissions"
  ON public.class_unit_submissions FOR SELECT TO authenticated
  USING (
    private.is_class_unit_staff(class_unit_id, auth.uid())
    OR submitter_user_id = auth.uid()
    OR (released_at IS NOT NULL AND auth.uid() = ANY(member_user_ids))
  );

DROP POLICY IF EXISTS "Enrolled students submit their work" ON public.class_unit_submissions;
CREATE POLICY "Enrolled students submit their work"
  ON public.class_unit_submissions FOR INSERT TO authenticated
  WITH CHECK (
    submitter_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id = class_unit_submissions.class_unit_id
         AND e.user_id = auth.uid() AND e.revoked_at IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM public.user_notifications n
       WHERE n.recipient_user_id = auth.uid() AND n.category = 'assignment'
         AND n.entity_id = class_unit_submissions.assignment_id
         AND n.class_unit_id = class_unit_submissions.class_unit_id
    )
    AND auth.uid() = ANY(member_user_ids)
    AND NOT EXISTS (
      SELECT 1 FROM unnest(member_user_ids) member_id
       WHERE NOT EXISTS (
         SELECT 1 FROM public.class_unit_enrollments e
          WHERE e.class_unit_id = class_unit_submissions.class_unit_id
            AND e.user_id = member_id AND e.revoked_at IS NULL
       )
    )
  );

DROP POLICY IF EXISTS "Assigned lecturers release grades" ON public.class_unit_submissions;
CREATE POLICY "Assigned lecturers release grades"
  ON public.class_unit_submissions FOR UPDATE TO authenticated
  USING (private.is_class_unit_staff(class_unit_id, auth.uid()))
  WITH CHECK (private.is_class_unit_staff(class_unit_id, auth.uid()));

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('assignment-submissions', 'assignment-submissions', false, 20971520)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 20971520;

DROP POLICY IF EXISTS "Participants read submission files" ON storage.objects;
CREATE POLICY "Participants read submission files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'assignment-submissions'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_submissions s
       WHERE s.id::text = (storage.foldername(storage.objects.name))[3]
         AND (private.is_class_unit_staff(s.class_unit_id, auth.uid())
              OR s.submitter_user_id = auth.uid()
              OR (s.released_at IS NOT NULL AND auth.uid() = ANY(s.member_user_ids)))
    )
  );

DROP POLICY IF EXISTS "Students upload their submission files" ON storage.objects;
CREATE POLICY "Students upload their submission files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'assignment-submissions'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id::text = (storage.foldername(storage.objects.name))[1]
         AND e.user_id = auth.uid() AND e.revoked_at IS NULL
    )
    AND (storage.foldername(storage.objects.name))[2] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Students remove their unrecorded submission files" ON storage.objects;
CREATE POLICY "Students remove their unrecorded submission files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'assignment-submissions'
    AND (storage.foldername(storage.objects.name))[2] = auth.uid()::text
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public' AND tablename = 'class_unit_submissions'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.class_unit_submissions;
  END IF;
END;
$$;
