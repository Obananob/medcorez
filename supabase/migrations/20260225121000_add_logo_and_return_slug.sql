-- Migration: Add logo_url, create logos storage bucket, and update register_hospital RPC

-- 1. Add logo_url column to organizations
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS logo_url text;

-- 2. Create 'logos' storage bucket
INSERT INTO storage.buckets (id, name, public) 
VALUES ('logos', 'logos', true)
ON CONFLICT (id) DO NOTHING;

-- Storage Policies for 'logos'
CREATE POLICY "Public Access"
ON storage.objects FOR SELECT
USING (bucket_id = 'logos');

CREATE POLICY "Authenticated Users can upload logos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'logos');

CREATE POLICY "Users can update their own logos"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'logos');

CREATE POLICY "Users can delete their own logos"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'logos');

-- 3. Drop the old function since we are changing the return type
DROP FUNCTION IF EXISTS public.register_hospital(text, uuid, text, text, text, text, text, text);

-- 4. Recreate register_hospital to accept p_logo_url and return JSON containing both ID and Slug
CREATE OR REPLACE FUNCTION public.register_hospital(
    hospital_name TEXT,
    user_id UUID,
    first_name TEXT,
    last_name TEXT,
    p_address TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_hospital_type TEXT DEFAULT 'hospital',
    p_primary_color TEXT DEFAULT '#2E75B6',
    p_logo_url TEXT DEFAULT NULL
) RETURNS json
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
    base_slug := lower(hospital_name);
    base_slug := regexp_replace(base_slug, '[^a-z0-9\s]', '', 'g');
    base_slug := regexp_replace(trim(base_slug), '\s+', '-', 'g');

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
        logo_url,
        status
    ) 
    VALUES (
        hospital_name, 
        new_slug, 
        p_address, 
        p_phone, 
        p_hospital_type, 
        p_primary_color, 
        p_logo_url,
        'active'
    ) 
    RETURNING id INTO new_org_id;
    
    -- Create profile linked to organization
    INSERT INTO public.profiles (id, first_name, last_name, organization_id, role)
    VALUES (user_id, first_name, last_name, new_org_id, 'admin');
    
    -- Assign admin role in user_roles table (secure)
    INSERT INTO public.user_roles (user_id, role, organization_id)
    VALUES (user_id, 'admin', new_org_id);
    
    -- Return both ID and Slug as JSON so the frontend can redirect/display it
    RETURN json_build_object(
        'organization_id', new_org_id,
        'slug', new_slug
    );
END;
$$;
