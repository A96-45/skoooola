-- Repair legacy active class members whose unit enrollments were never
-- provisioned. Explicit, active unit exclusions remain in force.
CREATE OR REPLACE FUNCTION public.sync_my_class_unit_enrollments()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  changed_count integer;
BEGIN
  IF actor_id IS NULL OR public.get_my_app_role() IS DISTINCT FROM 'student' THEN
    RETURN 0;
  END IF;

  INSERT INTO public.class_unit_enrollments (class_unit_id, user_id, revoked_at)
  SELECT unit_row.id, actor_id, NULL
    FROM public.class_units unit_row
    JOIN public.class_members member_row
      ON member_row.class_id = unit_row.class_id
     AND member_row.user_id = actor_id
     AND member_row.status = 'active'
   WHERE unit_row.archived_at IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.class_unit_exclusions exclusion_row
        WHERE exclusion_row.class_unit_id = unit_row.id
          AND exclusion_row.class_member_id = member_row.id
          AND exclusion_row.revoked_at IS NULL
     )
  ON CONFLICT (class_unit_id, user_id) DO UPDATE
     SET revoked_at = NULL, enrolled_at = now()
   WHERE public.class_unit_enrollments.revoked_at IS NOT NULL;
  GET DIAGNOSTICS changed_count = ROW_COUNT;
  RETURN changed_count;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_my_class_unit_enrollments()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_my_class_unit_enrollments() TO authenticated;
