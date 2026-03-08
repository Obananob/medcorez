
-- Function: Super admin can set their impersonation context (org + role) in profiles
CREATE OR REPLACE FUNCTION public.set_super_admin_context(target_org_id uuid, target_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Verify caller is a super admin
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  -- Verify the org exists
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = target_org_id) THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  -- Upsert profile row for the super admin
  INSERT INTO public.profiles (id, first_name, last_name, organization_id, role)
  VALUES (auth.uid(), 'Super', 'Admin', target_org_id, target_role)
  ON CONFLICT (id) DO UPDATE SET
    organization_id = target_org_id,
    role = target_role;
END;
$$;

-- Function: Super admin clears their impersonation context
CREATE OR REPLACE FUNCTION public.clear_super_admin_context()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.super_admins WHERE id = auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: not a super admin';
  END IF;

  -- Remove the profile row so they go back to pure super admin mode
  DELETE FROM public.profiles WHERE id = auth.uid();
END;
$$;
