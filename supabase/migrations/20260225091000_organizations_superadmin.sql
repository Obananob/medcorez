-- Migration: Update organizations, add super_admins, and update register_hospital RPC

-- 1. Add new columns to organizations table
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS slug text UNIQUE,
  ADD COLUMN IF NOT EXISTS primary_color text NOT NULL DEFAULT '#2E75B6',
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS hospital_type text NOT NULL DEFAULT 'hospital',
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- Note: address column already exists on organizations (added in earlier migration)
-- If it does not exist in your environment, uncomment the line below:
-- ADD COLUMN IF NOT EXISTS address text;

-- Make slug NOT NULL for future rows, but handle existing ones gracefully first
-- We'll set it to a default UUID string for existing rows to satisfy UNIQUE + NOT NULL
UPDATE public.organizations 
SET slug = gen_random_uuid()::text 
WHERE slug IS NULL;

ALTER TABLE public.organizations 
  ALTER COLUMN slug SET NOT NULL;

-- 2. Create super_admins table
CREATE TABLE IF NOT EXISTS public.super_admins (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS on super_admins
ALTER TABLE public.super_admins ENABLE ROW LEVEL SECURITY;

-- Policy: Only super admins can read their own row
CREATE POLICY "Super admins can read own record"
  ON public.super_admins
  FOR SELECT
  USING (auth.uid() = id);

-- 3. Update register_hospital RPC
CREATE OR REPLACE FUNCTION public.register_hospital(
    hospital_name TEXT,
    user_id UUID,
    first_name TEXT,
    last_name TEXT,
    p_address TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_hospital_type TEXT DEFAULT 'hospital',
    p_primary_color TEXT DEFAULT '#2E75B6'
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    new_org_id UUID;
    base_slug TEXT;
    new_slug TEXT;
    slug_counter INTEGER := 1;
    slug_exists BOOLEAN;
BEGIN
    -- Auto-generate slug from hospital_name
    -- 1. Convert to lowercase
    -- 2. Replace non-alphanumeric chars with spaces (temporarily)
    -- 3. Replace spaces with hyphens
    base_slug := lower(hospital_name);
    base_slug := regexp_replace(base_slug, '[^a-z0-9\s]', '', 'g');
    base_slug := regexp_replace(trim(base_slug), '\s+', '-', 'g');

    -- Default fallback if slug generation results in empty string
    IF base_slug = '' THEN
        base_slug := 'hospital';
    END IF;

    new_slug := base_slug;

    -- Loop to ensure unique slug
    LOOP
        SELECT EXISTS (
            SELECT 1 FROM public.organizations WHERE slug = new_slug
        ) INTO slug_exists;

        EXIT WHEN NOT slug_exists;

        -- If exists, append counter and check again
        slug_counter := slug_counter + 1;
        new_slug := base_slug || '-' || slug_counter::text;
    END LOOP;

    -- Create organization with new columns and generated slug
    INSERT INTO public.organizations (
        name, 
        slug, 
        address, 
        phone, 
        hospital_type, 
        primary_color, 
        status
    ) 
    VALUES (
        hospital_name, 
        new_slug, 
        p_address, 
        p_phone, 
        p_hospital_type, 
        p_primary_color, 
        'active'
    ) 
    RETURNING id INTO new_org_id;
    
    -- Create profile linked to organization
    INSERT INTO public.profiles (id, first_name, last_name, organization_id, role)
    VALUES (user_id, first_name, last_name, new_org_id, 'admin');
    
    -- Assign admin role in user_roles table (secure)
    INSERT INTO public.user_roles (user_id, role, organization_id)
    VALUES (user_id, 'admin', new_org_id);
    
    RETURN new_org_id;
END;
$$;
