-- Skola Backend Phase 2: Classes, Memberships, Units & Lecturer Invitations
-- Additive migration building on 20261202090000_google_auth_roles.sql

CREATE TABLE IF NOT EXISTS public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  join_code text NOT NULL UNIQUE,
  university text NOT NULL,
  programme text NOT NULL,
  year text NOT NULL,
  semester text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.class_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'rep')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unit_staff (
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (unit_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.lecturer_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  invited_email text NOT NULL,
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturer_invites ENABLE ROW LEVEL SECURITY;

-- Class members can read their classes
CREATE POLICY "Members read own classes"
  ON public.classes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = classes.id AND cm.user_id = auth.uid()
    )
    OR created_by = auth.uid()
  );

-- Reps create classes
CREATE POLICY "Authenticated users create classes"
  ON public.classes FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

-- Members read memberships in their class
CREATE POLICY "Members read class_members"
  ON public.class_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = class_members.class_id AND cm.user_id = auth.uid()
    )
  );

-- Class members and accepted lecturers can read units
CREATE POLICY "Enrolled students and accepted staff read units"
  ON public.units FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = units.class_id AND cm.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.unit_staff us
      WHERE us.unit_id = units.id AND us.user_id = auth.uid()
    )
  );

-- Class Reps can create units in their own class
CREATE POLICY "Reps create units in own class"
  ON public.units FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.class_id = units.class_id AND cm.user_id = auth.uid() AND cm.role = 'rep'
    )
  );

-- RPC: Student joins class immediately with a valid join code
CREATE OR REPLACE FUNCTION public.join_class_by_code(p_join_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_class_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT id INTO v_class_id
  FROM public.classes
  WHERE upper(trim(join_code)) = upper(trim(p_join_code));

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Invalid class join code.';
  END IF;

  INSERT INTO public.class_members (class_id, user_id, role)
  VALUES (v_class_id, auth.uid(), 'student')
  ON CONFLICT (class_id, user_id) DO NOTHING;

  RETURN v_class_id;
END;
$$;

-- RPC: Lecturer accepts or declines an invitation to a unit
CREATE OR REPLACE FUNCTION public.respond_to_lecturer_invite(p_invite_id uuid, p_accept boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_unit_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  UPDATE public.lecturer_invites
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      responded_at = now()
  WHERE id = p_invite_id
  RETURNING unit_id INTO v_unit_id;

  IF v_unit_id IS NULL THEN
    RAISE EXCEPTION 'Invitation not found.';
  END IF;

  IF p_accept THEN
    INSERT INTO public.unit_staff (unit_id, user_id)
    VALUES (v_unit_id, auth.uid())
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.join_class_by_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_lecturer_invite(uuid, boolean) TO authenticated;
