-- Fix 1: Replace overly permissive organizations SELECT policy with a slug-based SECURITY DEFINER function
DROP POLICY IF EXISTS "Public can read organization by slug" ON public.organizations;

CREATE OR REPLACE FUNCTION public.get_organization_by_slug(p_slug text)
RETURNS SETOF public.organizations
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.organizations WHERE slug = p_slug LIMIT 1;
$$;

-- Fix 2: Restrict app_logs INSERT to authenticated users with proper checks
DROP POLICY IF EXISTS "Users can insert logs" ON public.app_logs;

CREATE POLICY "Authenticated users can insert own logs"
ON public.app_logs
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND (organization_id IS NULL OR organization_id = get_user_organization_id(auth.uid()))
);