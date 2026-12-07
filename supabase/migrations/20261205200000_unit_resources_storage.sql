-- Private, cross-device unit learning resources.
CREATE TABLE IF NOT EXISTS public.class_unit_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_unit_id uuid NOT NULL REFERENCES public.class_units(id) ON DELETE CASCADE,
  title text NOT NULL,
  file_name text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520),
  mime_type text NOT NULL CHECK (
    mime_type IN (
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'image/jpeg',
      'image/png'
    )
  ),
  category text NOT NULL CHECK (category IN ('Slides', 'Notes', 'Past Paper')),
  storage_path text NOT NULL UNIQUE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (storage_path = (class_unit_id::text || '/' || id::text))
);

CREATE INDEX IF NOT EXISTS class_unit_resources_unit_uploaded
  ON public.class_unit_resources (class_unit_id, uploaded_at DESC)
  WHERE archived_at IS NULL;

ALTER TABLE public.class_unit_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.class_unit_resources FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.class_unit_resources TO authenticated;

DROP POLICY IF EXISTS "Unit participants read resources" ON public.class_unit_resources;
CREATE POLICY "Unit participants read resources"
  ON public.class_unit_resources FOR SELECT TO authenticated
  USING (
    archived_at IS NULL
    AND (
      private.is_class_unit_staff(class_unit_id, auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.class_unit_enrollments AS enrollment_row
         WHERE enrollment_row.class_unit_id = class_unit_resources.class_unit_id
           AND enrollment_row.user_id = auth.uid()
           AND enrollment_row.revoked_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS "Assigned lecturers create resources" ON public.class_unit_resources;
CREATE POLICY "Assigned lecturers create resources"
  ON public.class_unit_resources FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND private.is_class_unit_staff(class_unit_id, auth.uid())
    AND storage_path = (class_unit_id::text || '/' || id::text)
  );

DROP POLICY IF EXISTS "Assigned lecturers remove resource metadata" ON public.class_unit_resources;
CREATE POLICY "Assigned lecturers remove resource metadata"
  ON public.class_unit_resources FOR DELETE TO authenticated
  USING (private.is_class_unit_staff(class_unit_id, auth.uid()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'unit-resources',
  'unit-resources',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Unit participants read resource objects" ON storage.objects;
CREATE POLICY "Unit participants read resource objects"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'unit-resources'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_resources AS resource_row
       WHERE resource_row.storage_path = storage.objects.name
         AND resource_row.archived_at IS NULL
         AND (
           private.is_class_unit_staff(resource_row.class_unit_id, auth.uid())
           OR EXISTS (
             SELECT 1 FROM public.class_unit_enrollments AS enrollment_row
              WHERE enrollment_row.class_unit_id = resource_row.class_unit_id
                AND enrollment_row.user_id = auth.uid()
                AND enrollment_row.revoked_at IS NULL
           )
         )
    )
  );

DROP POLICY IF EXISTS "Assigned lecturers upload resource objects" ON storage.objects;
CREATE POLICY "Assigned lecturers upload resource objects"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'unit-resources'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_staff AS staff_row
       WHERE staff_row.class_unit_id::text = (storage.foldername(storage.objects.name))[1]
         AND staff_row.user_id = auth.uid()
         AND staff_row.revoked_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Assigned lecturers delete resource objects" ON storage.objects;
CREATE POLICY "Assigned lecturers delete resource objects"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'unit-resources'
    AND EXISTS (
      SELECT 1 FROM public.class_unit_staff AS staff_row
       WHERE staff_row.class_unit_id::text = (storage.foldername(storage.objects.name))[1]
         AND staff_row.user_id = auth.uid()
         AND staff_row.revoked_at IS NULL
    )
  );
