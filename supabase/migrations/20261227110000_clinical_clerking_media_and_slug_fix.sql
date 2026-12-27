-- Batch 2 Migration:
-- 1. Fix get_organization_by_slug case-insensitivity & anon permissions
-- 2. Add respiratory_rate to vitals, occupation/religion to patients
-- 3. Create clinical_clerkings table for Nurse -> Doctor async workflow
-- 4. Create clinical_media table & storage bucket for supporting images/videos

-- 1. Fix slug lookup RPC (case-insensitive + granted to anon & authenticated)
CREATE OR REPLACE FUNCTION public.get_organization_by_slug(p_slug text)
RETURNS SETOF public.organizations
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT *
  FROM public.organizations
  WHERE lower(slug) = lower(trim(p_slug))
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_organization_by_slug(text) TO anon, authenticated;

-- 2. Vitals & Patient demographic extensions
ALTER TABLE public.vitals
  ADD COLUMN IF NOT EXISTS respiratory_rate integer;

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS occupation text,
  ADD COLUMN IF NOT EXISTS religion text;

-- 3. Clinical Clerkings (Nurse / CHO structured clerking -> Doctor async review)
CREATE TABLE IF NOT EXISTS public.clinical_clerkings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  clerked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  occupation text,
  religion text,
  presenting_complaints jsonb NOT NULL DEFAULT '[]'::jsonb,
  history_of_presenting_complaints text,
  past_medical_surgical_history text,
  past_obstetric_history text,
  family_history text,
  social_history text,
  review_of_systems text,
  physical_exam jsonb NOT NULL DEFAULT '{}'::jsonb,
  investigations_summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (appointment_id)
);

ALTER TABLE public.clinical_clerkings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_clerkings' AND policyname = 'Org users can view clerkings'
  ) THEN
    CREATE POLICY "Org users can view clerkings"
    ON public.clinical_clerkings FOR SELECT TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_clerkings' AND policyname = 'Org users can insert clerkings'
  ) THEN
    CREATE POLICY "Org users can insert clerkings"
    ON public.clinical_clerkings FOR INSERT TO authenticated
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_clerkings' AND policyname = 'Org users can update clerkings'
  ) THEN
    CREATE POLICY "Org users can update clerkings"
    ON public.clinical_clerkings FOR UPDATE TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 4. Clinical Media (supporting photos & videos for patients/visits)
CREATE TABLE IF NOT EXISTS public.clinical_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  category text NOT NULL DEFAULT 'clinical_photo',
  file_url text NOT NULL,
  caption text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.clinical_media ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_media' AND policyname = 'Org users can view clinical media'
  ) THEN
    CREATE POLICY "Org users can view clinical media"
    ON public.clinical_media FOR SELECT TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_media' AND policyname = 'Org users can insert clinical media'
  ) THEN
    CREATE POLICY "Org users can insert clinical media"
    ON public.clinical_media FOR INSERT TO authenticated
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'clinical_media' AND policyname = 'Org users can delete clinical media'
  ) THEN
    CREATE POLICY "Org users can delete clinical media"
    ON public.clinical_media FOR DELETE TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

INSERT INTO storage.buckets (id, name, public)
VALUES ('clinical-media', 'clinical-media', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated upload clinical media'
  ) THEN
    CREATE POLICY "Authenticated upload clinical media"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'clinical-media');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read clinical media'
  ) THEN
    CREATE POLICY "Public read clinical media"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'clinical-media');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated delete clinical media'
  ) THEN
    CREATE POLICY "Authenticated delete clinical media"
    ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'clinical-media');
  END IF;
END $$;
