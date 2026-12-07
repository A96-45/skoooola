-- Make joining an existing class a true catch-up flow. Membership and unit
-- enrollment remain server-authoritative; this backfills only content that
-- the new member is now allowed to read. Private submissions/grades are never
-- copied into the catch-up feed.

CREATE OR REPLACE FUNCTION private.backfill_class_join_history(
  p_class_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.class_members cm
     WHERE cm.class_id = p_class_id AND cm.user_id = p_user_id AND cm.status = 'active'
  ) THEN RETURN; END IF;

  -- Class-wide announcements published before this student joined.
  INSERT INTO public.user_notifications (
    recipient_user_id, category, entity_id, title, body, payload, created_at
  )
  SELECT p_user_id, 'announcement', a.id, a.title, a.body,
         jsonb_build_object('class_id', a.class_id, 'announcement_id', a.id), a.created_at
    FROM public.class_announcements a
   WHERE a.class_id = p_class_id
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;

  -- Unit history is visible only where the student has active enrollment.
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload, created_at
  )
  SELECT p_user_id, a.class_unit_id, 'announcement', a.id, a.title, a.body,
         jsonb_build_object('announcement_id', a.id), a.created_at
    FROM public.class_unit_announcements a
    JOIN public.class_unit_enrollments e ON e.class_unit_id = a.class_unit_id
      AND e.user_id = p_user_id AND e.revoked_at IS NULL
    JOIN public.class_units u ON u.id = a.class_unit_id
   WHERE u.class_id = p_class_id AND u.archived_at IS NULL
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;

  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload, created_at
  )
  SELECT p_user_id, r.class_unit_id, 'resource', r.id, 'Learning material available', r.title,
         jsonb_build_object('resource_id', r.id, 'file_name', r.file_name), r.uploaded_at
    FROM public.class_unit_resources r
    JOIN public.class_unit_enrollments e ON e.class_unit_id = r.class_unit_id
      AND e.user_id = p_user_id AND e.revoked_at IS NULL
    JOIN public.class_units u ON u.id = r.class_unit_id
   WHERE u.class_id = p_class_id AND u.archived_at IS NULL AND r.archived_at IS NULL
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;

  -- Canonical assignments are the source of truth. Reuse a published payload
  -- when available so task documents and group allocations are preserved.
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload, created_at
  )
  SELECT p_user_id, a.class_unit_id, 'assignment', a.id,
         'Assignment: ' || a.title, a.title,
         jsonb_build_object('assignment', coalesce(
           (SELECT n.payload -> 'assignment'
              FROM public.user_notifications n
             WHERE n.category = 'assignment' AND n.entity_id = a.id
               AND n.payload ? 'assignment'
             ORDER BY n.created_at ASC LIMIT 1),
           jsonb_build_object(
             'id', a.id, 'unit_id', a.class_unit_id, 'title', a.title,
             'instructions', a.instructions, 'type', a.assignment_type,
             'due_date', a.due_at, 'late_cutoff_at', a.late_cutoff_at,
             'max_attempts', a.max_attempts, 'created_at', a.published_at,
             'task_docs', '[]'::jsonb,
             'groups', coalesce((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', g.group_id,
                 'name', g.group_name,
                 'member_user_ids', coalesce((
                   SELECT jsonb_agg(m.user_id ORDER BY m.user_id)
                     FROM public.class_unit_assignment_group_members m
                    WHERE m.assignment_id = g.assignment_id AND m.group_id = g.group_id
                 ), '[]'::jsonb),
                 'members', coalesce((
                   SELECT jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.member_name)
                                    ORDER BY m.user_id)
                     FROM public.class_unit_assignment_group_members m
                    WHERE m.assignment_id = g.assignment_id AND m.group_id = g.group_id
                 ), '[]'::jsonb)
               ) ORDER BY g.group_id)
                 FROM public.class_unit_assignment_groups g
                WHERE g.assignment_id = a.id
             ), '[]'::jsonb)
           )
         )), a.published_at
    FROM public.class_unit_assignments a
    JOIN public.class_unit_enrollments e ON e.class_unit_id = a.class_unit_id
      AND e.user_id = p_user_id AND e.revoked_at IS NULL
    JOIN public.class_units u ON u.id = a.class_unit_id
   WHERE u.class_id = p_class_id AND u.archived_at IS NULL AND a.archived_at IS NULL
     AND NOT private.is_class_unit_staff(a.class_unit_id, p_user_id)
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;

  -- Assessment records are represented durably as unit notifications today.
  -- Replay prior assessment notices only; submission and grade events remain private.
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload, created_at
  )
  SELECT p_user_id, source.class_unit_id, 'assessment', source.entity_id,
         source.title, source.body, source.payload, source.created_at
    FROM public.user_notifications source
    JOIN public.class_units u ON u.id = source.class_unit_id
    JOIN public.class_unit_enrollments e ON e.class_unit_id = source.class_unit_id
      AND e.user_id = p_user_id AND e.revoked_at IS NULL
   WHERE u.class_id = p_class_id AND u.archived_at IS NULL
     AND source.category = 'assessment' AND source.recipient_user_id <> p_user_id
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION private.backfill_class_join_history(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.backfill_history_after_class_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.user_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM private.backfill_class_join_history(NEW.class_id, NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.backfill_history_after_class_membership()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS backfill_history_after_class_membership ON public.class_members;
CREATE TRIGGER backfill_history_after_class_membership
  AFTER INSERT OR UPDATE OF status ON public.class_members
  FOR EACH ROW EXECUTE FUNCTION private.backfill_history_after_class_membership();

CREATE OR REPLACE FUNCTION private.backfill_history_after_unit_enrollment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_class_id uuid;
BEGIN
  IF NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
  SELECT u.class_id INTO parent_class_id FROM public.class_units u
   WHERE u.id = NEW.class_unit_id AND u.archived_at IS NULL;
  IF parent_class_id IS NOT NULL THEN
    PERFORM private.backfill_class_join_history(parent_class_id, NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.backfill_history_after_unit_enrollment()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS backfill_history_after_unit_enrollment ON public.class_unit_enrollments;
CREATE TRIGGER backfill_history_after_unit_enrollment
  AFTER INSERT OR UPDATE OF revoked_at ON public.class_unit_enrollments
  FOR EACH ROW EXECUTE FUNCTION private.backfill_history_after_unit_enrollment();

-- Topics and assessment dates used to live only in the lecturer's SQLite file,
-- so a class join from another device had nothing authoritative to download.
CREATE TABLE IF NOT EXISTS public.class_unit_topics (
  id uuid PRIMARY KEY,
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 180),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS class_unit_topics_unit_order
  ON public.class_unit_topics(class_unit_id, sort_order, id);
ALTER TABLE public.class_unit_topics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_topics FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_unit_topics TO authenticated;
DROP POLICY IF EXISTS "Unit participants read topics" ON public.class_unit_topics;
CREATE POLICY "Unit participants read topics" ON public.class_unit_topics
  FOR SELECT TO authenticated USING (
    private.is_class_unit_staff(class_unit_id, auth.uid()) OR EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id = class_unit_topics.class_unit_id
         AND e.user_id = auth.uid() AND e.revoked_at IS NULL
    )
  );
DROP POLICY IF EXISTS "Assigned lecturers manage topics" ON public.class_unit_topics;
CREATE POLICY "Assigned lecturers manage topics" ON public.class_unit_topics
  FOR ALL TO authenticated
  USING (private.is_class_unit_staff(class_unit_id, auth.uid()))
  WITH CHECK (private.is_class_unit_staff(class_unit_id, auth.uid()));

CREATE TABLE IF NOT EXISTS public.class_unit_assessments (
  id uuid PRIMARY KEY,
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  assessment_type text NOT NULL CHECK (assessment_type IN ('CAT 1', 'CAT 2', 'Exam')),
  scheduled_at timestamptz NOT NULL,
  venue text NOT NULL DEFAULT '' CHECK (length(venue) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_unit_id, assessment_type)
);
CREATE INDEX IF NOT EXISTS class_unit_assessments_unit_date
  ON public.class_unit_assessments(class_unit_id, scheduled_at);
ALTER TABLE public.class_unit_assessments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_unit_assessments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_unit_assessments TO authenticated;
DROP POLICY IF EXISTS "Unit participants read scheduled assessments" ON public.class_unit_assessments;
CREATE POLICY "Unit participants read scheduled assessments" ON public.class_unit_assessments
  FOR SELECT TO authenticated USING (
    private.is_class_unit_staff(class_unit_id, auth.uid()) OR EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id = class_unit_assessments.class_unit_id
         AND e.user_id = auth.uid() AND e.revoked_at IS NULL
    )
  );
DROP POLICY IF EXISTS "Assigned lecturers manage assessments" ON public.class_unit_assessments;
CREATE POLICY "Assigned lecturers manage assessments" ON public.class_unit_assessments
  FOR ALL TO authenticated
  USING (private.is_class_unit_staff(class_unit_id, auth.uid()))
  WITH CHECK (private.is_class_unit_staff(class_unit_id, auth.uid()));
