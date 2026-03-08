CREATE POLICY "Public can read organization by slug"
ON public.organizations
FOR SELECT
TO anon, authenticated
USING (true);