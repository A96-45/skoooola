CREATE OR REPLACE FUNCTION public.get_unit_lecturer_display_names(p_class_unit_ids uuid[])
RETURNS TABLE(class_unit_id uuid, lecturer_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT staff_row.class_unit_id,
         coalesce(
           nullif(btrim(user_row.raw_user_meta_data ->> 'full_name'), ''),
           nullif(btrim(user_row.raw_user_meta_data ->> 'name'), ''),
           nullif(btrim(concat_ws(' ',
             user_row.raw_user_meta_data ->> 'given_name',
             user_row.raw_user_meta_data ->> 'family_name'
           )), ''),
           'Lecturer'
         ) AS lecturer_name
    FROM public.class_unit_staff AS staff_row
    JOIN public.class_units AS unit_row ON unit_row.id = staff_row.class_unit_id
    JOIN auth.users AS user_row ON user_row.id = staff_row.user_id
   WHERE staff_row.class_unit_id = ANY(coalesce(p_class_unit_ids, ARRAY[]::uuid[]))
     AND staff_row.revoked_at IS NULL
     AND auth.uid() IS NOT NULL
     AND (
       staff_row.user_id = auth.uid()
       OR public.is_class_rep(unit_row.class_id)
       OR EXISTS (
         SELECT 1 FROM public.class_unit_enrollments AS enrollment_row
          WHERE enrollment_row.class_unit_id = staff_row.class_unit_id
            AND enrollment_row.user_id = auth.uid()
            AND enrollment_row.revoked_at IS NULL
       )
     )
   ORDER BY staff_row.class_unit_id, lecturer_name;
$$;

REVOKE ALL ON FUNCTION public.get_unit_lecturer_display_names(uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_unit_lecturer_display_names(uuid[])
  TO authenticated;
