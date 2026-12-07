CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_unit_id uuid REFERENCES public.class_units(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('assignment', 'announcement', 'resource', 'lesson_change', 'invite', 'system')),
  entity_id uuid,
  title text NOT NULL,
  body text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (recipient_user_id, category, entity_id)
);

CREATE INDEX IF NOT EXISTS user_notifications_recipient_recent
  ON public.user_notifications (recipient_user_id, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_notifications FROM PUBLIC, anon;
GRANT SELECT ON public.user_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.user_notifications TO authenticated;

DROP POLICY IF EXISTS "Users read their notifications" ON public.user_notifications;
CREATE POLICY "Users read their notifications"
  ON public.user_notifications FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid());

DROP POLICY IF EXISTS "Users mark their notifications read" ON public.user_notifications;
CREATE POLICY "Users mark their notifications read"
  ON public.user_notifications FOR UPDATE TO authenticated
  USING (recipient_user_id = auth.uid())
  WITH CHECK (recipient_user_id = auth.uid());

CREATE OR REPLACE FUNCTION private.notify_unit_enrollees(
  p_class_unit_id uuid,
  p_category text,
  p_entity_id uuid,
  p_title text,
  p_body text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload
  )
  SELECT enrollment_row.user_id, p_class_unit_id, p_category, p_entity_id,
         p_title, p_body, coalesce(p_payload, '{}'::jsonb)
    FROM public.class_unit_enrollments AS enrollment_row
   WHERE enrollment_row.class_unit_id = p_class_unit_id
     AND enrollment_row.revoked_at IS NULL
     AND NOT private.is_class_unit_staff(p_class_unit_id, enrollment_row.user_id)
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
$$;
REVOKE ALL ON FUNCTION private.notify_unit_enrollees(uuid, text, uuid, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.notify_new_unit_resource()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.notify_unit_enrollees(
    NEW.class_unit_id, 'resource', NEW.id, 'New learning material', NEW.title,
    jsonb_build_object('resource_id', NEW.id, 'file_name', NEW.file_name)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_new_unit_resource ON public.class_unit_resources;
CREATE TRIGGER notify_new_unit_resource
  AFTER INSERT ON public.class_unit_resources
  FOR EACH ROW EXECUTE FUNCTION private.notify_new_unit_resource();

CREATE OR REPLACE FUNCTION private.notify_new_unit_announcement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.notify_unit_enrollees(
    NEW.class_unit_id, 'announcement', NEW.id, NEW.title, NEW.body,
    jsonb_build_object('announcement_id', NEW.id)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_new_unit_announcement ON public.class_unit_announcements;
CREATE TRIGGER notify_new_unit_announcement
  AFTER INSERT ON public.class_unit_announcements
  FOR EACH ROW EXECUTE FUNCTION private.notify_new_unit_announcement();

CREATE OR REPLACE FUNCTION private.notify_unit_lesson_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lesson_title text;
BEGIN
  lesson_title := CASE WHEN TG_OP = 'INSERT' THEN 'New lesson scheduled' ELSE 'Lesson updated' END;
  PERFORM private.notify_unit_enrollees(
    NEW.class_unit_id, 'lesson_change', gen_random_uuid(), lesson_title,
    NEW.day || ' ' || NEW.start_time::text || '–' || NEW.end_time::text || ' · ' || NEW.venue,
    jsonb_build_object('lesson_id', NEW.id)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_unit_lesson_change ON public.class_unit_lessons;
CREATE TRIGGER notify_unit_lesson_change
  AFTER INSERT OR UPDATE ON public.class_unit_lessons
  FOR EACH ROW EXECUTE FUNCTION private.notify_unit_lesson_change();

CREATE OR REPLACE FUNCTION private.notify_unit_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  recipient uuid;
  unit_row public.class_units%ROWTYPE;
  class_row public.classes%ROWTYPE;
  sender_name text;
BEGIN
  SELECT user_row.id INTO recipient FROM auth.users AS user_row
   WHERE lower(user_row.email) = lower(NEW.invited_email)
   ORDER BY user_row.created_at ASC LIMIT 1;
  IF recipient IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO unit_row FROM public.class_units WHERE id = NEW.class_unit_id;
  SELECT * INTO class_row FROM public.classes WHERE id = unit_row.class_id;
  SELECT coalesce(user_row.raw_user_meta_data ->> 'name', user_row.email, 'Class Representative')
    INTO sender_name FROM auth.users AS user_row WHERE user_row.id = NEW.invited_by;
  INSERT INTO public.user_notifications (
    recipient_user_id, class_unit_id, category, entity_id, title, body, payload
  ) VALUES (
    recipient, NEW.class_unit_id, 'invite', NEW.id,
    'Unit teaching invitation',
    coalesce(sender_name, 'Class Representative') || ' invited you to teach ' || unit_row.code ||
      ' (' || class_row.name || ', ' || class_row.university || ').',
    jsonb_build_object('invite_id', NEW.id)
  ) ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_unit_invitation ON public.class_unit_lecturer_invites;
CREATE TRIGGER notify_unit_invitation
  AFTER INSERT ON public.class_unit_lecturer_invites
  FOR EACH ROW EXECUTE FUNCTION private.notify_unit_invitation();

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
  SELECT enrollment_row.user_id, p_class_unit_id, 'assignment', p_assignment_id,
         'New assignment: ' || (p_payload ->> 'title'),
         p_payload ->> 'title',
         jsonb_build_object('assignment', p_payload)
    FROM public.class_unit_enrollments AS enrollment_row
   WHERE enrollment_row.class_unit_id = p_class_unit_id
     AND enrollment_row.revoked_at IS NULL
  ON CONFLICT (recipient_user_id, category, entity_id) DO NOTHING;
  GET DIAGNOSTICS notify_count = ROW_COUNT;
  RETURN notify_count;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_unit_assignment_notification(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_unit_assignment_notification(uuid, uuid, jsonb)
  TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime'
       AND schemaname = 'public'
       AND tablename = 'user_notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_new_unit_resource() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_new_unit_announcement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_unit_invitation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_unit_lesson_change() FROM PUBLIC, anon, authenticated;
