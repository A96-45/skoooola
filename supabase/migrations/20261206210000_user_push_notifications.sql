-- Register Expo push tokens per signed-in user and send durable app alerts to Android/iOS.
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.user_push_tokens (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, expo_push_token)
);

ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_push_tokens FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_push_tokens TO authenticated;

DROP POLICY IF EXISTS "Users manage their push tokens" ON public.user_push_tokens;
CREATE POLICY "Users manage their push tokens"
  ON public.user_push_tokens FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION private.send_user_notification_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, net, pg_temp
AS $$
DECLARE
  token_row record;
BEGIN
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

DROP TRIGGER IF EXISTS user_notification_send_push ON public.user_notifications;
CREATE TRIGGER user_notification_send_push
  AFTER INSERT ON public.user_notifications
  FOR EACH ROW EXECUTE FUNCTION private.send_user_notification_push();
