-- Server-authoritative assignments, submission receipts, and append-only grading history.
CREATE TABLE IF NOT EXISTS public.class_unit_assignments (
  id uuid PRIMARY KEY,
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE RESTRICT,
  author_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  instructions text NOT NULL DEFAULT '',
  assignment_type text NOT NULL CHECK (assignment_type IN ('individual', 'group')),
  due_at timestamptz NOT NULL,
  late_cutoff_at timestamptz NOT NULL CHECK (late_cutoff_at >= due_at),
  max_attempts integer NOT NULL DEFAULT 1 CHECK (max_attempts BETWEEN 1 AND 10),
  published_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS class_unit_assignments_unit_due
  ON public.class_unit_assignments(class_unit_id, due_at)
  WHERE archived_at IS NULL;

-- Preserve assignments already visible through durable assignment notifications.
INSERT INTO public.class_unit_assignments (
  id, class_unit_id, author_user_id, title, instructions, assignment_type, due_at, late_cutoff_at, max_attempts
)
SELECT DISTINCT ON (n.entity_id)
  n.entity_id, n.class_unit_id, staff.user_id,
  coalesce(n.payload #>> '{assignment,title}', n.title),
  coalesce(n.payload #>> '{assignment,instructions}', ''),
  CASE WHEN n.payload #>> '{assignment,type}' = 'group' THEN 'group' ELSE 'individual' END,
  coalesce((n.payload #>> '{assignment,due_date}')::timestamptz, now()),
  coalesce((n.payload #>> '{assignment,late_cutoff_at}')::timestamptz,
    coalesce((n.payload #>> '{assignment,due_date}')::timestamptz, now())),
  greatest(1, least(10, coalesce((n.payload #>> '{assignment,max_attempts}')::integer, 1)))
FROM public.user_notifications n
JOIN public.class_unit_staff staff ON staff.class_unit_id = n.class_unit_id AND staff.revoked_at IS NULL
WHERE n.category = 'assignment' AND n.entity_id IS NOT NULL AND n.class_unit_id IS NOT NULL
ORDER BY n.entity_id, staff.assigned_at
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.class_unit_assignment_groups (
  assignment_id uuid NOT NULL REFERENCES public.class_unit_assignments(id) ON DELETE RESTRICT,
  group_id text NOT NULL,
  group_name text NOT NULL,
  PRIMARY KEY (assignment_id, group_id)
);
CREATE TABLE IF NOT EXISTS public.class_unit_assignment_group_members (
  assignment_id uuid NOT NULL,
  group_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  member_name text NOT NULL,
  PRIMARY KEY (assignment_id, group_id, user_id),
  FOREIGN KEY (assignment_id, group_id)
    REFERENCES public.class_unit_assignment_groups(assignment_id, group_id) ON DELETE RESTRICT
);
ALTER TABLE public.class_unit_assignment_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_unit_assignment_group_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_assignment_groups, public.class_unit_assignment_group_members
  FROM PUBLIC, anon, authenticated;

ALTER TABLE public.class_unit_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.class_unit_assignments TO authenticated;
DROP POLICY IF EXISTS "Unit participants read published assignments" ON public.class_unit_assignments;
CREATE POLICY "Unit participants read published assignments"
  ON public.class_unit_assignments FOR SELECT TO authenticated
  USING (
    archived_at IS NULL AND (
      private.is_class_unit_staff(class_unit_id, auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.class_unit_enrollments e
         WHERE e.class_unit_id = class_unit_assignments.class_unit_id
           AND e.user_id = auth.uid() AND e.revoked_at IS NULL
      )
    )
  );

CREATE TABLE IF NOT EXISTS public.class_unit_grading_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.class_unit_submissions(id) ON DELETE RESTRICT,
  grader_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  grade text NOT NULL CHECK (length(btrim(grade)) BETWEEN 1 AND 80),
  feedback text NOT NULL DEFAULT '' CHECK (length(feedback) <= 5000),
  grading_mode text NOT NULL CHECK (grading_mode IN ('individual', 'shared', 'shared_with_adjustments')),
  released_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL CHECK (version > 0),
  UNIQUE (submission_id, version)
);

ALTER TABLE public.class_unit_grading_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_grading_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.class_unit_grading_events TO authenticated;
DROP POLICY IF EXISTS "Lecturers and released recipients read grading history" ON public.class_unit_grading_events;
CREATE POLICY "Lecturers and released recipients read grading history"
  ON public.class_unit_grading_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_unit_submissions s
       WHERE s.id = class_unit_grading_events.submission_id
         AND (private.is_class_unit_staff(s.class_unit_id, auth.uid())
              OR (s.released_at IS NOT NULL AND auth.uid() = ANY(s.member_user_ids)))
    )
  );

-- The notification payload was the only remote assignment record. Keep the
-- existing API signature, but persist a canonical, queryable assignment first.
CREATE OR REPLACE FUNCTION public.publish_unit_assignment_notification(
  p_class_unit_id uuid,
  p_assignment_id uuid,
  p_payload jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  notify_count integer;
  assignment_type text;
  max_attempts integer;
  due_at timestamptz;
  late_cutoff_at timestamptz;
  group_row jsonb;
  member_row jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_class_unit_staff(p_class_unit_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the assigned lecturer can publish this assignment.';
  END IF;
  IF coalesce(p_payload ->> 'title', '') = '' THEN
    RAISE EXCEPTION 'Assignment title is required.';
  END IF;
  assignment_type := coalesce(p_payload ->> 'type', 'individual');
  IF assignment_type NOT IN ('individual', 'group') THEN
    RAISE EXCEPTION 'Assignment type is invalid.';
  END IF;
  due_at := (p_payload ->> 'due_date')::timestamptz;
  IF due_at IS NULL THEN RAISE EXCEPTION 'A valid assignment deadline is required.'; END IF;
  late_cutoff_at := coalesce((p_payload ->> 'late_cutoff_at')::timestamptz, due_at);
  IF late_cutoff_at < due_at OR late_cutoff_at > due_at + interval '7 days' THEN
    RAISE EXCEPTION 'Late cutoff must be between the deadline and seven days after it.';
  END IF;
  max_attempts := greatest(1, least(10, coalesce((p_payload ->> 'max_attempts')::integer, 1)));

  INSERT INTO public.class_unit_assignments (
    id, class_unit_id, author_user_id, title, instructions, assignment_type, due_at, late_cutoff_at, max_attempts
  ) VALUES (
    p_assignment_id, p_class_unit_id, auth.uid(), btrim(p_payload ->> 'title'),
    coalesce(p_payload ->> 'instructions', ''), assignment_type, due_at, late_cutoff_at, max_attempts
  ) ON CONFLICT (id) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.class_unit_assignments a
     WHERE a.id = p_assignment_id AND a.class_unit_id = p_class_unit_id
       AND a.author_user_id = auth.uid()
  ) THEN RAISE EXCEPTION 'Assignment could not be published.'; END IF;

  IF assignment_type = 'group' THEN
    IF coalesce(jsonb_typeof(p_payload -> 'groups'), 'null') <> 'array'
       OR jsonb_array_length(p_payload -> 'groups') = 0 THEN
      RAISE EXCEPTION 'Group assignments need a published group allocation.';
    END IF;
    FOR group_row IN SELECT value FROM jsonb_array_elements(p_payload -> 'groups') LOOP
      IF coalesce(group_row ->> 'id', '') = '' OR coalesce(group_row ->> 'name', '') = '' THEN
        RAISE EXCEPTION 'A group allocation is incomplete.';
      END IF;
      INSERT INTO public.class_unit_assignment_groups(assignment_id, group_id, group_name)
      VALUES (p_assignment_id, group_row ->> 'id', group_row ->> 'name')
      ON CONFLICT DO NOTHING;
      IF coalesce(jsonb_typeof(group_row -> 'member_user_ids'), 'null') <> 'array'
         OR coalesce(jsonb_array_length(group_row -> 'member_user_ids'), 0) < 1 THEN
        RAISE EXCEPTION 'A group must have at least one member.';
      END IF;
      FOR member_row IN
        SELECT jsonb_build_object(
          'id', ids.value #>> '{}',
          'name', coalesce(names.value #>> '{}', 'Student')
        )
        FROM jsonb_array_elements(group_row -> 'member_user_ids') WITH ORDINALITY ids(value, ordinal)
        LEFT JOIN jsonb_array_elements(coalesce(group_row -> 'members', '[]'::jsonb)) WITH ORDINALITY names(value, ordinal)
          ON names.ordinal = ids.ordinal
      LOOP
        INSERT INTO public.class_unit_assignment_group_members(assignment_id, group_id, user_id, member_name)
        VALUES (p_assignment_id, group_row ->> 'id', (member_row ->> 'id')::uuid, member_row ->> 'name')
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;
    IF EXISTS (
      SELECT 1 FROM public.class_unit_assignment_group_members m
      LEFT JOIN public.class_unit_enrollments e
        ON e.class_unit_id = p_class_unit_id AND e.user_id = m.user_id AND e.revoked_at IS NULL
      WHERE m.assignment_id = p_assignment_id AND e.user_id IS NULL
    ) THEN RAISE EXCEPTION 'Group members must be actively enrolled in this unit.'; END IF;
    IF EXISTS (
      SELECT m.user_id FROM public.class_unit_assignment_group_members m
       WHERE m.assignment_id = p_assignment_id
       GROUP BY m.user_id HAVING count(*) > 1
    ) THEN RAISE EXCEPTION 'A student can belong to only one group for this assignment.'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id = p_class_unit_id AND e.revoked_at IS NULL
         AND NOT private.is_class_unit_staff(p_class_unit_id, e.user_id)
         AND NOT EXISTS (
           SELECT 1 FROM public.class_unit_assignment_group_members m
            WHERE m.assignment_id = p_assignment_id AND m.user_id = e.user_id
         )
    ) THEN RAISE EXCEPTION 'Assign every enrolled student to a group before publishing.'; END IF;
  END IF;

  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload
  )
  SELECT e.user_id, p_class_unit_id, 'assignment', p_assignment_id,
         'New assignment: ' || btrim(p_payload ->> 'title'),
         btrim(p_payload ->> 'title'), jsonb_build_object('assignment', p_payload)
    FROM public.class_unit_enrollments e
   WHERE e.class_unit_id = p_class_unit_id AND e.revoked_at IS NULL
     AND NOT private.is_class_unit_staff(p_class_unit_id, e.user_id)
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
  GET DIAGNOSTICS notify_count = ROW_COUNT;
  RETURN notify_count;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_unit_assignment_notification(uuid, uuid, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_unit_assignment_notification(uuid, uuid, jsonb)
  TO authenticated;

ALTER TABLE public.class_unit_submissions
  ADD COLUMN IF NOT EXISTS client_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS offline_delivery boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS late_submission boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS grade_version integer NOT NULL DEFAULT 0;
ALTER TABLE public.class_unit_submissions
  DROP CONSTRAINT IF EXISTS class_unit_submissions_assignment_id_fkey;
ALTER TABLE public.class_unit_submissions
  ADD CONSTRAINT class_unit_submissions_assignment_id_fkey
  FOREIGN KEY (assignment_id) REFERENCES public.class_unit_assignments(id) ON DELETE RESTRICT;

REVOKE INSERT, UPDATE, DELETE ON public.class_unit_submissions FROM authenticated;
GRANT SELECT ON public.class_unit_submissions TO authenticated;
DROP POLICY IF EXISTS "Enrolled students submit their work" ON public.class_unit_submissions;
DROP POLICY IF EXISTS "Assigned lecturers release grades" ON public.class_unit_submissions;
DROP POLICY IF EXISTS "Unit participants read permitted submissions" ON public.class_unit_submissions;
CREATE POLICY "Unit participants read permitted submissions"
  ON public.class_unit_submissions FOR SELECT TO authenticated
  USING (
    private.is_class_unit_staff(class_unit_id, auth.uid())
    OR submitter_user_id = auth.uid()
    OR auth.uid() = ANY(member_user_ids)
  );

CREATE OR REPLACE FUNCTION public.submit_unit_assignment(
  p_submission_id uuid,
  p_assignment_id uuid,
  p_class_unit_id uuid,
  p_idempotency_key text,
  p_content_note text,
  p_files jsonb,
  p_client_attempt_at timestamptz,
  p_group_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  assignment_row public.class_unit_assignments%ROWTYPE;
  existing_row public.class_unit_submissions%ROWTYPE;
  attempt_no integer;
  file_row jsonb;
  now_at timestamptz := now();
  offline_value boolean := false;
  late_value boolean := false;
  members uuid[];
  member_names_snapshot text[];
  submission_name text;
BEGIN
  IF actor_id IS NULL THEN RAISE EXCEPTION 'Sign in before submitting your work.'; END IF;
  IF length(btrim(coalesce(p_idempotency_key, ''))) NOT BETWEEN 8 AND 180 THEN
    RAISE EXCEPTION 'Submission reference is invalid.';
  END IF;
  IF length(coalesce(p_content_note, '')) > 10000 THEN RAISE EXCEPTION 'Submission note is too long.'; END IF;
  IF jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 5 THEN
    RAISE EXCEPTION 'Attach up to five files per submission.';
  END IF;

  SELECT * INTO existing_row FROM public.class_unit_submissions
   WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF existing_row.submitter_user_id <> actor_id THEN RAISE EXCEPTION 'Submission reference is already in use.'; END IF;
    RETURN jsonb_build_object('submission_id', existing_row.id, 'attempt_number', existing_row.attempt_number,
      'submitted_at', existing_row.submitted_at, 'offline_delivery', existing_row.offline_delivery,
      'late_submission', existing_row.late_submission);
  END IF;

  SELECT * INTO assignment_row FROM public.class_unit_assignments
   WHERE id = p_assignment_id AND class_unit_id = p_class_unit_id AND archived_at IS NULL
   FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This assignment is no longer available.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.class_unit_enrollments e
     WHERE e.class_unit_id = p_class_unit_id AND e.user_id = actor_id AND e.revoked_at IS NULL
  ) THEN RAISE EXCEPTION 'You are no longer enrolled in this unit.'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_notifications n
     WHERE n.recipient_user_id = actor_id AND n.category = 'assignment'
       AND n.entity_id = p_assignment_id AND n.class_unit_id = p_class_unit_id
  ) THEN RAISE EXCEPTION 'This assignment has not been published to your account.'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_assignment_id::text || ':' || actor_id::text || ':' || coalesce(p_group_id, ''), 0
  ));
  SELECT * INTO existing_row FROM public.class_unit_submissions
   WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF existing_row.submitter_user_id <> actor_id THEN RAISE EXCEPTION 'Submission reference is already in use.'; END IF;
    RETURN jsonb_build_object('submission_id', existing_row.id, 'attempt_number', existing_row.attempt_number,
      'submitted_at', existing_row.submitted_at, 'offline_delivery', existing_row.offline_delivery,
      'late_submission', existing_row.late_submission);
  END IF;

  IF now_at > assignment_row.late_cutoff_at THEN RAISE EXCEPTION 'The submission deadline and late window have passed.'; END IF;
  late_value := now_at > assignment_row.due_at;
  IF p_client_attempt_at IS NOT NULL AND p_client_attempt_at < now_at - interval '2 minutes' THEN
    offline_value := true;
  END IF;
  IF assignment_row.assignment_type = 'individual' THEN
    IF p_group_id IS NOT NULL THEN RAISE EXCEPTION 'This is an individual assignment.'; END IF;
    members := ARRAY[actor_id];
    member_names_snapshot := ARRAY[coalesce((SELECT nullif(raw_user_meta_data ->> 'full_name', '') FROM auth.users WHERE id = actor_id), 'Student')];
    submission_name := member_names_snapshot[1];
    SELECT count(*) + 1 INTO attempt_no FROM public.class_unit_submissions s
     WHERE s.assignment_id = p_assignment_id AND s.submitter_user_id = actor_id AND s.group_id IS NULL;
  ELSE
    IF p_group_id IS NULL THEN RAISE EXCEPTION 'Choose your assigned group before submitting.'; END IF;
    SELECT array_agg(m.user_id ORDER BY m.user_id), array_agg(m.member_name ORDER BY m.user_id), g.group_name
      INTO members, member_names_snapshot, submission_name
      FROM public.class_unit_assignment_groups g
      JOIN public.class_unit_assignment_group_members m USING (assignment_id, group_id)
     WHERE g.assignment_id = p_assignment_id AND g.group_id = p_group_id
     GROUP BY g.group_name;
    IF members IS NULL OR NOT actor_id = ANY(members) THEN
      RAISE EXCEPTION 'You are not a member of this assignment group.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM unnest(members) member_id
       WHERE NOT EXISTS (SELECT 1 FROM public.class_unit_enrollments e
          WHERE e.class_unit_id = p_class_unit_id AND e.user_id = member_id AND e.revoked_at IS NULL)
    ) THEN RAISE EXCEPTION 'Group membership changed. Ask your lecturer to review the group before submitting.'; END IF;
    SELECT count(*) + 1 INTO attempt_no FROM public.class_unit_submissions s
     WHERE s.assignment_id = p_assignment_id AND s.group_id = p_group_id;
  END IF;
  IF attempt_no > assignment_row.max_attempts THEN RAISE EXCEPTION 'You have used all allowed attempts.'; END IF;
  IF length(btrim(coalesce(p_content_note, ''))) = 0 AND jsonb_array_length(coalesce(p_files, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Add a submission note or attach at least one file.';
  END IF;

  FOR file_row IN SELECT value FROM jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) LOOP
    IF coalesce(file_row ->> 'name', '') = '' OR coalesce(file_row ->> 'path', '') NOT LIKE
       p_class_unit_id::text || '/' || actor_id::text || '/' || p_submission_id::text || '/%' THEN
      RAISE EXCEPTION 'A submission file reference is invalid.';
    END IF;
    IF coalesce((file_row ->> 'size')::bigint, 0) NOT BETWEEN 1 AND 20971520 THEN
      RAISE EXCEPTION 'Each submission file must be under 20 MB.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'assignment-submissions' AND o.name = file_row ->> 'path') THEN
      RAISE EXCEPTION 'A submission file has not finished uploading.';
    END IF;
  END LOOP;

  INSERT INTO public.class_unit_submissions (
    id, class_unit_id, assignment_id, assignment_title, submitter_user_id, group_id,
    student_or_group_name, member_user_ids, member_names, attempt_number,
    content_note, files, submitted_at, client_attempt_at, offline_delivery, late_submission, idempotency_key
  ) VALUES (
    p_submission_id, p_class_unit_id, p_assignment_id, assignment_row.title, actor_id,
    p_group_id, submission_name,
    members, member_names_snapshot,
    attempt_no, btrim(coalesce(p_content_note, '')), coalesce(p_files, '[]'::jsonb), now_at,
    p_client_attempt_at, offline_value, late_value,
    p_idempotency_key
  ) RETURNING * INTO existing_row;

  INSERT INTO public.user_notifications (recipient_user_id, class_unit_id, category, entity_id, title, body, payload)
  SELECT DISTINCT s.user_id, p_class_unit_id, 'submission', existing_row.id,
         'New submission: ' || assignment_row.title,
         'A student submitted work.', jsonb_build_object('assignment_id', p_assignment_id)
    FROM public.class_unit_staff s
   WHERE s.class_unit_id = p_class_unit_id AND s.revoked_at IS NULL
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;

  RETURN jsonb_build_object('submission_id', existing_row.id, 'attempt_number', attempt_no,
    'submitted_at', existing_row.submitted_at, 'offline_delivery', existing_row.offline_delivery,
    'late_submission', existing_row.late_submission);
END;
$$;
REVOKE ALL ON FUNCTION public.submit_unit_assignment(uuid, uuid, uuid, text, text, jsonb, timestamptz, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_unit_assignment(uuid, uuid, uuid, text, text, jsonb, timestamptz, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.release_assignment_grade(
  p_submission_id uuid,
  p_grade text,
  p_feedback text,
  p_grading_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  submission_row public.class_unit_submissions%ROWTYPE;
  next_version integer;
  released_at_value timestamptz := now();
BEGIN
  IF actor_id IS NULL THEN RAISE EXCEPTION 'Sign in before releasing grades.'; END IF;
  SELECT * INTO submission_row FROM public.class_unit_submissions
   WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND OR NOT private.is_class_unit_staff(submission_row.class_unit_id, actor_id) THEN
    RAISE EXCEPTION 'You do not have access to grade this submission.';
  END IF;
  IF length(btrim(coalesce(p_grade, ''))) NOT BETWEEN 1 AND 80
     OR length(coalesce(p_feedback, '')) > 5000 THEN
    RAISE EXCEPTION 'Enter a valid grade and feedback.';
  END IF;
  IF p_grading_mode NOT IN ('individual', 'shared', 'shared_with_adjustments') THEN
    RAISE EXCEPTION 'Grading mode is invalid.';
  END IF;
  IF submission_row.group_id IS NULL AND p_grading_mode <> 'individual' THEN
    RAISE EXCEPTION 'Individual assignments require individual grading.';
  END IF;
  IF submission_row.group_id IS NOT NULL AND p_grading_mode <> 'shared' THEN
    RAISE EXCEPTION 'This group assignment is configured for a shared grade.';
  END IF;

  next_version := submission_row.grade_version + 1;
  UPDATE public.class_unit_submissions
     SET grade = btrim(p_grade), feedback = btrim(coalesce(p_feedback, '')),
         released_at = released_at_value, grade_version = next_version
   WHERE id = p_submission_id;
  INSERT INTO public.class_unit_grading_events (
    submission_id, grader_user_id, grade, feedback, grading_mode, released_at, version
  ) VALUES (
    p_submission_id, actor_id, btrim(p_grade), btrim(coalesce(p_feedback, '')),
    p_grading_mode, released_at_value, next_version
  );
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload
  )
  SELECT target_id, submission_row.class_unit_id, 'grade', p_submission_id,
         'Grade released: ' || submission_row.assignment_title,
         'Your result is ' || btrim(p_grade) || CASE WHEN btrim(coalesce(p_feedback, '')) = '' THEN '' ELSE ' · ' || btrim(p_feedback) END,
         jsonb_build_object('grade', btrim(p_grade), 'version', next_version)
    FROM unnest(submission_row.member_user_ids) AS target_id
  ON CONFLICT (recipient_user_id, category, entity_id) DO UPDATE
     SET title = EXCLUDED.title, body = EXCLUDED.body, payload = EXCLUDED.payload,
         read_at = NULL, created_at = released_at_value;
  RETURN jsonb_build_object('released_at', released_at_value, 'version', next_version);
END;
$$;
REVOKE ALL ON FUNCTION public.release_assignment_grade(uuid, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_assignment_grade(uuid, text, text, text)
  TO authenticated;

-- Uploads may be retried before receipt, but become immutable once referenced by a submission.
DROP POLICY IF EXISTS "Participants read submission files" ON storage.objects;
CREATE POLICY "Participants read submission files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'assignment-submissions' AND (
      (storage.foldername(name))[2] = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.class_unit_submissions s
         WHERE s.id::text = (storage.foldername(name))[3]
           AND (private.is_class_unit_staff(s.class_unit_id, auth.uid())
                OR s.submitter_user_id = auth.uid()
                OR auth.uid() = ANY(s.member_user_ids))
      )
    )
  );
DROP POLICY IF EXISTS "Students upload their submission files" ON storage.objects;
CREATE POLICY "Students upload their submission files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'assignment-submissions'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id::text = (storage.foldername(name))[1]
         AND e.user_id = auth.uid() AND e.revoked_at IS NULL
    )
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND (storage.foldername(name))[3] IS NOT NULL
  );
DROP POLICY IF EXISTS "Students retry unrecorded submission uploads" ON storage.objects;
CREATE POLICY "Students retry unrecorded submission uploads"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'assignment-submissions'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND NOT EXISTS (
      SELECT 1 FROM public.class_unit_submissions s
       WHERE s.id::text = (storage.foldername(name))[3]
    )
  )
  WITH CHECK (
    bucket_id = 'assignment-submissions'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND NOT EXISTS (
      SELECT 1 FROM public.class_unit_submissions s
       WHERE s.id::text = (storage.foldername(name))[3]
    )
  );

DROP POLICY IF EXISTS "Students remove their unrecorded submission files" ON storage.objects;
CREATE POLICY "Students remove their unrecorded submission files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'assignment-submissions'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND NOT EXISTS (
      SELECT 1 FROM public.class_unit_submissions s
       WHERE s.id::text = (storage.foldername(name))[3]
    )
  );

