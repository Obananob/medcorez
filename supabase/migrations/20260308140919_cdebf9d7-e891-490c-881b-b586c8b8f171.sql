
-- 1. get_super_admin_stats: Returns platform-wide KPI counts
CREATE OR REPLACE FUNCTION public.get_super_admin_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  result JSON;
BEGIN
  -- Verify caller is a super admin
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  SELECT json_build_object(
    'total_hospitals', (SELECT COUNT(*) FROM public.organizations),
    'active_hospitals', (SELECT COUNT(*) FROM public.organizations WHERE status = 'active'),
    'restricted_hospitals', (SELECT COUNT(*) FROM public.organizations WHERE status IN ('paused', 'restricted')),
    'total_staff', (SELECT COUNT(*) FROM public.staff),
    'total_patients', (SELECT COUNT(*) FROM public.patients)
  ) INTO result;

  RETURN result;
END;
$$;

-- 2. get_super_admin_hospitals: Returns all hospitals with staff/patient counts
CREATE OR REPLACE FUNCTION public.get_super_admin_hospitals()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  result JSON;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  SELECT json_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      o.id,
      o.name,
      o.slug,
      o.hospital_type,
      o.plan,
      o.status,
      o.created_at,
      COALESCE(s.cnt, 0) AS staff_count,
      COALESCE(p.cnt, 0) AS patient_count
    FROM public.organizations o
    LEFT JOIN (SELECT organization_id, COUNT(*)::int AS cnt FROM public.staff GROUP BY organization_id) s ON s.organization_id = o.id
    LEFT JOIN (SELECT organization_id, COUNT(*)::int AS cnt FROM public.patients GROUP BY organization_id) p ON p.organization_id = o.id
    ORDER BY o.created_at DESC
  ) t;

  RETURN COALESCE(result, '[]'::json);
END;
$$;

-- 3. update_hospital_status: Allows super admin to change org status
CREATE OR REPLACE FUNCTION public.update_hospital_status(target_org_id UUID, new_status TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  IF new_status NOT IN ('active', 'paused', 'restricted') THEN
    RAISE EXCEPTION 'Invalid status: %', new_status;
  END IF;

  UPDATE public.organizations SET status = new_status WHERE id = target_org_id;
END;
$$;

-- 4. delete_hospital: Cascade-deletes an entire organization and its data
CREATE OR REPLACE FUNCTION public.delete_hospital(target_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  -- Delete in dependency order
  DELETE FROM public.vitals WHERE appointment_id IN (SELECT id FROM public.appointments WHERE organization_id = target_org_id);
  DELETE FROM public.prescriptions WHERE organization_id = target_org_id;
  DELETE FROM public.lab_requests WHERE organization_id = target_org_id;
  DELETE FROM public.invoices WHERE organization_id = target_org_id;
  DELETE FROM public.anc_visits WHERE organization_id = target_org_id;
  DELETE FROM public.anc_enrollments WHERE organization_id = target_org_id;
  DELETE FROM public.appointments WHERE organization_id = target_org_id;
  DELETE FROM public.inventory WHERE organization_id = target_org_id;
  DELETE FROM public.patients WHERE organization_id = target_org_id;
  DELETE FROM public.staff WHERE organization_id = target_org_id;
  DELETE FROM public.app_logs WHERE organization_id = target_org_id;
  DELETE FROM public.user_roles WHERE organization_id = target_org_id;
  DELETE FROM public.profiles WHERE organization_id = target_org_id;
  DELETE FROM public.organizations WHERE id = target_org_id;
END;
$$;
