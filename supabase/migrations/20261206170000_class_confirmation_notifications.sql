CREATE OR REPLACE FUNCTION private.notify_unit_lesson_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  confirmation_title text;
  status_label text;
  notification_body text;
BEGIN
  status_label := CASE NEW.status
    WHEN 'online' THEN 'Online'
    WHEN 'physical' THEN 'Physical'
    WHEN 'no_class' THEN 'No class'
    ELSE 'Not confirmed'
  END;
  confirmation_title := CASE NEW.status
    WHEN 'online' THEN 'Class confirmed: Online'
    WHEN 'physical' THEN 'Class confirmed: Physical'
    WHEN 'no_class' THEN 'No class today'
    ELSE 'Class timetable updated'
  END;
  notification_body := NEW.day || ' | ' || NEW.start_time::text || '-' ||
    NEW.end_time::text || ' | ' || NEW.venue;
  IF nullif(btrim(coalesce(NEW.status_note, '')), '') IS NOT NULL THEN
    notification_body := notification_body || ' | ' || btrim(NEW.status_note);
  END IF;

  PERFORM private.notify_unit_enrollees(
    NEW.class_unit_id,
    'lesson_change',
    gen_random_uuid(),
    confirmation_title,
    notification_body,
    jsonb_build_object(
      'lesson_id', NEW.id,
      'status', NEW.status,
      'status_label', status_label,
      'day', NEW.day,
      'start_time', NEW.start_time,
      'end_time', NEW.end_time,
      'venue', NEW.venue,
      'online_link', NEW.online_link
    )
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.notify_unit_lesson_change()
  FROM PUBLIC, anon, authenticated;
