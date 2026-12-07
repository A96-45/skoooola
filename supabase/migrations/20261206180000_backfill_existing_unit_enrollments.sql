-- Enroll active members in existing units, preserving active rep exclusions.
INSERT INTO public.class_unit_enrollments (class_unit_id, user_id, revoked_at)
SELECT unit_row.id, member_row.user_id, NULL
  FROM public.class_units AS unit_row
  JOIN public.class_members AS member_row
    ON member_row.class_id = unit_row.class_id
   AND member_row.status = 'active'
 WHERE unit_row.archived_at IS NULL
   AND NOT EXISTS (
     SELECT 1
       FROM public.class_unit_exclusions AS exclusion_row
      WHERE exclusion_row.class_unit_id = unit_row.id
        AND exclusion_row.class_member_id = member_row.id
        AND exclusion_row.revoked_at IS NULL
   )
ON CONFLICT (class_unit_id, user_id)
DO UPDATE SET revoked_at = NULL, enrolled_at = now()
 WHERE public.class_unit_enrollments.revoked_at IS NOT NULL;
