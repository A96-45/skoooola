-- Extend durable alerts to the events that were previously only cached on one device.
ALTER TABLE public.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_category_check;
ALTER TABLE public.user_notifications
  ADD CONSTRAINT user_notifications_category_check
  CHECK (category IN (
    'assignment', 'announcement', 'resource', 'lesson_change', 'invite', 'system',
    'assessment', 'submission', 'grade', 'group'
  ));

-- Assignment alerts target enrolled students only, never the lecturer who published it.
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
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_class_unit_staff(p_class_unit_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the assigned lecturer can publish this assignment.';
  END IF;
  IF coalesce(p_payload ->> 'title', '') = '' OR coalesce(p_payload ->> 'due_date', '') = '' THEN
    RAISE EXCEPTION 'Assignment title and deadline are required.';
  END IF;
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload
  )
  SELECT e.user_id, p_class_unit_id, 'assignment', p_assignment_id,
         'New assignment: ' || (p_payload ->> 'title'),
         p_payload ->> 'title', jsonb_build_object('assignment', p_payload)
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

CREATE OR REPLACE FUNCTION private.notify_new_class_announcement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_notifications (
    recipient_user_id, category, entity_id, title, body, payload
  )
  SELECT member_row.user_id, 'announcement', NEW.id, NEW.title, NEW.body,
         jsonb_build_object('class_id', NEW.class_id, 'announcement_id', NEW.id)
    FROM public.class_members AS member_row
   WHERE member_row.class_id = NEW.class_id
     AND member_row.status = 'active'
     AND member_row.user_id IS NOT NULL
     AND member_row.user_id <> NEW.author_id
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_new_class_announcement ON public.class_announcements;
CREATE TRIGGER notify_new_class_announcement
  AFTER INSERT ON public.class_announcements
  FOR EACH ROW EXECUTE FUNCTION private.notify_new_class_announcement();

-- Reposted assessments update their durable alert; send the changed date too.
DROP TRIGGER IF EXISTS user_notification_send_push_updated ON public.user_notifications;
CREATE TRIGGER user_notification_send_push_updated
  AFTER UPDATE OF title, body ON public.user_notifications
  FOR EACH ROW
  WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.body IS DISTINCT FROM NEW.body)
  EXECUTE FUNCTION private.send_user_notification_push();

-- A student submission notifies assigned lecturers; a lecturer grade release
-- notifies only the student accounts attached to that submission.
CREATE OR REPLACE FUNCTION public.publish_unit_work_notification(
  p_class_unit_id uuid,
  p_event text,
  p_entity_id uuid,
  p_title text,
  p_body text,
  p_recipient_user_ids uuid[] DEFAULT ARRAY[]::uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  recipient_count integer;
BEGIN
  IF nullif(btrim(coalesce(p_title, '')), '') IS NULL
     OR nullif(btrim(coalesce(p_body, '')), '') IS NULL
     OR length(p_title) > 180 OR length(p_body) > 1000 THEN
    RAISE EXCEPTION 'A valid notification title and body are required.';
  END IF;
  IF p_event = 'submission' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.class_unit_enrollments e
       WHERE e.class_unit_id = p_class_unit_id AND e.user_id = auth.uid()
         AND e.revoked_at IS NULL
    ) THEN RAISE EXCEPTION 'Only enrolled students can report submissions.'; END IF;
    INSERT INTO public.user_notifications (
      recipient_user_id, class_unit_id, category, entity_id, title, body
    )
    SELECT s.user_id, p_class_unit_id, 'submission', p_entity_id, p_title, p_body
      FROM public.class_unit_staff s
     WHERE s.class_unit_id = p_class_unit_id AND s.revoked_at IS NULL
    ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
  ELSIF p_event = 'grade' THEN
    IF NOT private.is_class_unit_staff(p_class_unit_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only assigned lecturers can release grades.';
    END IF;
    INSERT INTO public.user_notifications (
      recipient_user_id, class_unit_id, category, entity_id, title, body
    )
    SELECT DISTINCT e.user_id, p_class_unit_id, 'grade', p_entity_id, p_title, p_body
      FROM unnest(coalesce(p_recipient_user_ids, ARRAY[]::uuid[])) AS target(user_id)
      JOIN public.class_unit_enrollments e
        ON e.user_id = target.user_id AND e.class_unit_id = p_class_unit_id
       AND e.revoked_at IS NULL
    ON CONFLICT (recipient_user_id, category, entity_id) DO UPDATE
       SET title = EXCLUDED.title, body = EXCLUDED.body, read_at = NULL,
           created_at = now();
  ELSIF p_event = 'assessment' THEN
    IF NOT private.is_class_unit_staff(p_class_unit_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only assigned lecturers can publish assessment dates.';
    END IF;
    INSERT INTO public.user_notifications (
      recipient_user_id, class_unit_id, category, entity_id, title, body
    )
    SELECT e.user_id, p_class_unit_id, 'assessment', p_entity_id, p_title, p_body
      FROM public.class_unit_enrollments e
     WHERE e.class_unit_id = p_class_unit_id AND e.revoked_at IS NULL
    ON CONFLICT (recipient_user_id, category, entity_id) DO UPDATE
       SET title = EXCLUDED.title, body = EXCLUDED.body, read_at = NULL,
           created_at = now();
  ELSE
    RAISE EXCEPTION 'Unsupported notification event.';
  END IF;
  GET DIAGNOSTICS recipient_count = ROW_COUNT;
  RETURN recipient_count;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_unit_work_notification(uuid, text, uuid, text, text, uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_unit_work_notification(uuid, text, uuid, text, text, uuid[])
  TO authenticated;

REVOKE ALL ON FUNCTION private.notify_new_class_announcement() FROM PUBLIC, anon, authenticated;
