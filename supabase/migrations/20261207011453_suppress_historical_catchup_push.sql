-- Historical catch-up records keep their original content timestamps. Do not
-- turn them into a burst of OS pushes when they are first copied to a member.
CREATE OR REPLACE FUNCTION private.send_user_notification_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, net, pg_temp
AS $$
DECLARE
  token_row record;
BEGIN
  IF NEW.created_at < now() - interval '1 minute' THEN
    RETURN NEW;
  END IF;
  FOR token_row IN
    SELECT expo_push_token
      FROM public.user_push_tokens
     WHERE user_id = NEW.recipient_user_id
  LOOP
    PERFORM net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := jsonb_build_object(
        'to', token_row.expo_push_token,
        'title', NEW.title,
        'body', NEW.body,
        'sound', 'default',
        'priority', 'high',
        'channelId', 'default',
        'data', jsonb_build_object(
          'notificationId', NEW.id,
          'category', NEW.category,
          'unitId', NEW.class_unit_id,
          'entityId', NEW.entity_id
        )
      ),
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.send_user_notification_push()
  FROM PUBLIC, anon, authenticated, service_role;
