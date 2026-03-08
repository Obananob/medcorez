-- Migration for Super Admin Dashboard features

-- 1. Helper Function to verify Super Admin status
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.super_admins WHERE id = auth.uid()
  );
$$;

-- 2. Fetch Top-Level Statistics
CREATE OR REPLACE FUNCTION public.get_super_admin_stats()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_total_hospitals bigint;
  v_active_hospitals bigint;
  v_restricted_hospitals bigint;
  v_total_staff bigint;
  v_total_patients bigint;
BEGIN
  -- Security check
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  SELECT count(*) INTO v_total_hospitals FROM public.organizations;
  SELECT count(*) INTO v_active_hospitals FROM public.organizations WHERE status = 'active';
  SELECT count(*) INTO v_restricted_hospitals FROM public.organizations WHERE status IN ('paused', 'restricted');
  
  -- Staff count (profiles with non-null organization_id)
  SELECT count(*) INTO v_total_staff FROM public.profiles WHERE organization_id IS NOT NULL;
  
  -- Patients count
  SELECT count(*) INTO v_total_patients FROM public.patients;

  RETURN json_build_object(
    'total_hospitals', COALESCE(v_total_hospitals, 0),
    'active_hospitals', COALESCE(v_active_hospitals, 0),
    'restricted_hospitals', COALESCE(v_restricted_hospitals, 0),
    'total_staff', COALESCE(v_total_staff, 0),
    'total_patients', COALESCE(v_total_patients, 0)
  );
END;
$$;


-- 3. Fetch Hospitals List with Staff/Patient Counts
CREATE OR REPLACE FUNCTION public.get_super_admin_hospitals()
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  hospital_type text,
  plan text,
  status text,
  created_at timestamptz,
  staff_count bigint,
  patient_count bigint
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Security check
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  RETURN QUERY
  SELECT 
    o.id,
    o.name,
    o.slug,
    o.hospital_type,
    o.plan,
    o.status,
    o.created_at,
    (SELECT count(*) FROM public.profiles p WHERE p.organization_id = o.id) AS staff_count,
    (SELECT count(*) FROM public.patients pt WHERE pt.organization_id = o.id) AS patient_count
  FROM public.organizations o
  ORDER BY o.created_at DESC;
END;
$$;


-- 4. Update Hospital Status
CREATE OR REPLACE FUNCTION public.update_hospital_status(target_org_id uuid, new_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Security check
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  IF new_status NOT IN ('active', 'paused', 'restricted') THEN
    RAISE EXCEPTION 'Invalid status. Must be active, paused, or restricted.';
  END IF;

  UPDATE public.organizations
  SET status = new_status
  WHERE id = target_org_id;
END;
$$;


-- 5. Delete Hospital (Cascades down to profiles, patients, etc.)
CREATE OR REPLACE FUNCTION public.delete_hospital(target_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Security check
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  -- The foreign key constraints on profiles, patients, etc., should be ON DELETE CASCADE.
  -- Deleting the organization will sweep all related tenant data.
  DELETE FROM public.organizations WHERE id = target_org_id;
END;
$$;
