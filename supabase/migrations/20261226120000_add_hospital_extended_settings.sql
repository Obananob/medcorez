-- Add flexible JSONB settings column on organizations for per-hospital
-- branding, document footers, localization, and operational defaults
-- (also ready for future ward/bed & inpatient chart settings).

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure organization-logos bucket exists and is public for viewing
INSERT INTO storage.buckets (id, name, public)
VALUES ('organization-logos', 'organization-logos', true)
ON CONFLICT (id) DO NOTHING;

-- Backfill contact_phone from legacy phone column where missing
UPDATE public.organizations
SET contact_phone = phone
WHERE contact_phone IS NULL AND phone IS NOT NULL;

-- Ensure hospital admins can update their own organization's settings
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'organizations'
      AND policyname = 'Admins can update their organization'
  ) THEN
    CREATE POLICY "Admins can update their organization"
    ON public.organizations
    FOR UPDATE
    TO authenticated
    USING (
      id = public.get_user_organization_id(auth.uid())
      AND public.has_role(auth.uid(), 'admin')
    )
    WITH CHECK (
      id = public.get_user_organization_id(auth.uid())
      AND public.has_role(auth.uid(), 'admin')
    );
  END IF;
END $$;
