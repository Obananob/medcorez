-- Super Admin monitoring RPCs: view app_logs across facilities and inspect hospital details

CREATE OR REPLACE FUNCTION public.get_super_admin_logs(limit_count integer DEFAULT 100)
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  log_type text,
  message text,
  metadata jsonb,
  organization_id uuid,
  organization_name text,
  user_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.created_at,
    l.log_type,
    l.message,
    l.metadata,
    l.organization_id,
    o.name AS organization_name,
    l.user_id
  FROM public.app_logs l
  LEFT JOIN public.organizations o ON o.id = l.organization_id
  ORDER BY l.created_at DESC
  LIMIT GREATEST(1, LEAST(limit_count, 500));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_super_admin_hospital_detail(target_org_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
  v_staff_count bigint;
  v_active_staff bigint;
  v_patient_count bigint;
  v_appointment_count bigint;
  v_last_appointment timestamptz;
  v_paid_revenue numeric;
  v_unpaid_amount numeric;
  v_error_count_7d bigint;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied. Must be a super admin.';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = target_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  SELECT count(*), count(*) FILTER (WHERE is_active IS TRUE)
  INTO v_staff_count, v_active_staff
  FROM public.staff WHERE organization_id = target_org_id;

  SELECT count(*) INTO v_patient_count
  FROM public.patients WHERE organization_id = target_org_id;

  SELECT count(*), max(appointment_date)
  INTO v_appointment_count, v_last_appointment
  FROM public.appointments WHERE organization_id = target_org_id;

  SELECT
    COALESCE(sum(total_amount) FILTER (WHERE status = 'paid'), 0),
    COALESCE(sum(total_amount) FILTER (WHERE status = 'unpaid'), 0)
  INTO v_paid_revenue, v_unpaid_amount
  FROM public.invoices WHERE organization_id = target_org_id;

  SELECT count(*) INTO v_error_count_7d
  FROM public.app_logs
  WHERE organization_id = target_org_id
    AND created_at >= now() - interval '7 days';

  RETURN json_build_object(
    'id', v_org.id,
    'name', v_org.name,
    'slug', v_org.slug,
    'hospital_type', v_org.hospital_type,
    'status', v_org.status,
    'address', v_org.address,
    'phone', COALESCE(v_org.contact_phone, v_org.phone),
    'support_email', v_org.support_email,
    'currency_symbol', v_org.currency_symbol,
    'timezone', v_org.timezone,
    'primary_color', v_org.primary_color,
    'logo_url', v_org.logo_url,
    'created_at', v_org.created_at,
    'staff_count', COALESCE(v_staff_count, 0),
    'active_staff_count', COALESCE(v_active_staff, 0),
    'patient_count', COALESCE(v_patient_count, 0),
    'appointment_count', COALESCE(v_appointment_count, 0),
    'last_appointment_at', v_last_appointment,
    'paid_revenue', v_paid_revenue,
    'unpaid_amount', v_unpaid_amount,
    'error_count_7d', COALESCE(v_error_count_7d, 0)
  );
END;
$$;
