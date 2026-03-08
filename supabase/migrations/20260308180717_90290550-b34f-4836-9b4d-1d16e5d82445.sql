
-- ============================================================
-- FIX 1: CRITICAL - Prevent organization_id modification via profiles UPDATE
-- This closes the privilege escalation vulnerability where a user could
-- change their organization_id to access another org's data.
-- ============================================================

-- Drop the existing permissive UPDATE policy
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

-- Recreate with WITH CHECK that locks organization_id to its current value
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND organization_id = (SELECT p.organization_id FROM public.profiles p WHERE p.id = auth.uid())
  );

-- ============================================================
-- FIX 2: Restrict ALL sensitive table policies to 'authenticated' role
-- Currently many use default 'public' which includes anon users.
-- ============================================================

-- PROFILES
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS "Users can view profiles in same org" ON public.profiles;
CREATE POLICY "Users can view profiles in same org" ON public.profiles FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can insert profiles in their org" ON public.profiles;
CREATE POLICY "Users can insert profiles in their org" ON public.profiles FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

-- PATIENTS
DROP POLICY IF EXISTS "SaaS Isolation Policy" ON public.patients;
CREATE POLICY "SaaS Isolation Policy" ON public.patients FOR ALL TO authenticated
  USING (organization_id IN (SELECT profiles.organization_id FROM profiles WHERE profiles.id = auth.uid()));

-- APPOINTMENTS
DROP POLICY IF EXISTS "Users can create appointments in their org" ON public.appointments;
CREATE POLICY "Users can create appointments in their org" ON public.appointments FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view appointments in their org" ON public.appointments;
CREATE POLICY "Users can view appointments in their org" ON public.appointments FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update appointments in their org" ON public.appointments;
CREATE POLICY "Users can update appointments in their org" ON public.appointments FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete appointments in their org" ON public.appointments;
CREATE POLICY "Users can delete appointments in their org" ON public.appointments FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- STAFF
DROP POLICY IF EXISTS "Users can create staff in their org" ON public.staff;
CREATE POLICY "Users can create staff in their org" ON public.staff FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view staff in their org" ON public.staff;
CREATE POLICY "Users can view staff in their org" ON public.staff FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update staff in their org" ON public.staff;
CREATE POLICY "Users can update staff in their org" ON public.staff FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete staff in their org" ON public.staff;
CREATE POLICY "Users can delete staff in their org" ON public.staff FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- INVENTORY
DROP POLICY IF EXISTS "Users can create inventory in their org" ON public.inventory;
CREATE POLICY "Users can create inventory in their org" ON public.inventory FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view inventory in their org" ON public.inventory;
CREATE POLICY "Users can view inventory in their org" ON public.inventory FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update inventory in their org" ON public.inventory;
CREATE POLICY "Users can update inventory in their org" ON public.inventory FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete inventory in their org" ON public.inventory;
CREATE POLICY "Users can delete inventory in their org" ON public.inventory FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- INVOICES
DROP POLICY IF EXISTS "Users can create invoices in their org" ON public.invoices;
CREATE POLICY "Users can create invoices in their org" ON public.invoices FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view invoices in their org" ON public.invoices;
CREATE POLICY "Users can view invoices in their org" ON public.invoices FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update invoices in their org" ON public.invoices;
CREATE POLICY "Users can update invoices in their org" ON public.invoices FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete invoices in their org" ON public.invoices;
CREATE POLICY "Users can delete invoices in their org" ON public.invoices FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- PRESCRIPTIONS
DROP POLICY IF EXISTS "Users can create prescriptions in their org" ON public.prescriptions;
CREATE POLICY "Users can create prescriptions in their org" ON public.prescriptions FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view prescriptions in their org" ON public.prescriptions;
CREATE POLICY "Users can view prescriptions in their org" ON public.prescriptions FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update prescriptions in their org" ON public.prescriptions;
CREATE POLICY "Users can update prescriptions in their org" ON public.prescriptions FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete prescriptions in their org" ON public.prescriptions;
CREATE POLICY "Users can delete prescriptions in their org" ON public.prescriptions FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- LAB REQUESTS
DROP POLICY IF EXISTS "Users can create lab requests in their org" ON public.lab_requests;
CREATE POLICY "Users can create lab requests in their org" ON public.lab_requests FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view lab requests in their org" ON public.lab_requests;
CREATE POLICY "Users can view lab requests in their org" ON public.lab_requests FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update lab requests in their org" ON public.lab_requests;
CREATE POLICY "Users can update lab requests in their org" ON public.lab_requests FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete lab requests in their org" ON public.lab_requests;
CREATE POLICY "Users can delete lab requests in their org" ON public.lab_requests FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- ANC ENROLLMENTS
DROP POLICY IF EXISTS "Users can create ANC enrollments in their org" ON public.anc_enrollments;
CREATE POLICY "Users can create ANC enrollments in their org" ON public.anc_enrollments FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view ANC enrollments in their org" ON public.anc_enrollments;
CREATE POLICY "Users can view ANC enrollments in their org" ON public.anc_enrollments FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update ANC enrollments in their org" ON public.anc_enrollments;
CREATE POLICY "Users can update ANC enrollments in their org" ON public.anc_enrollments FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete ANC enrollments in their org" ON public.anc_enrollments;
CREATE POLICY "Users can delete ANC enrollments in their org" ON public.anc_enrollments FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- ANC VISITS
DROP POLICY IF EXISTS "Users can create ANC visits in their org" ON public.anc_visits;
CREATE POLICY "Users can create ANC visits in their org" ON public.anc_visits FOR INSERT TO authenticated WITH CHECK (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can view ANC visits in their org" ON public.anc_visits;
CREATE POLICY "Users can view ANC visits in their org" ON public.anc_visits FOR SELECT TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update ANC visits in their org" ON public.anc_visits;
CREATE POLICY "Users can update ANC visits in their org" ON public.anc_visits FOR UPDATE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can delete ANC visits in their org" ON public.anc_visits;
CREATE POLICY "Users can delete ANC visits in their org" ON public.anc_visits FOR DELETE TO authenticated USING (organization_id = get_user_organization_id(auth.uid()));

-- VITALS
DROP POLICY IF EXISTS "Users can create vitals for their org appointments" ON public.vitals;
CREATE POLICY "Users can create vitals for their org appointments" ON public.vitals FOR INSERT TO authenticated
  WITH CHECK (appointment_id IN (SELECT id FROM appointments WHERE organization_id = get_user_organization_id(auth.uid())));

DROP POLICY IF EXISTS "Users can view vitals for their org appointments" ON public.vitals;
CREATE POLICY "Users can view vitals for their org appointments" ON public.vitals FOR SELECT TO authenticated
  USING (appointment_id IN (SELECT id FROM appointments WHERE organization_id = get_user_organization_id(auth.uid())));

DROP POLICY IF EXISTS "Users can update vitals for their org appointments" ON public.vitals;
CREATE POLICY "Users can update vitals for their org appointments" ON public.vitals FOR UPDATE TO authenticated
  USING (appointment_id IN (SELECT id FROM appointments WHERE organization_id = get_user_organization_id(auth.uid())));

DROP POLICY IF EXISTS "Users can delete vitals for their org appointments" ON public.vitals;
CREATE POLICY "Users can delete vitals for their org appointments" ON public.vitals FOR DELETE TO authenticated
  USING (appointment_id IN (SELECT id FROM appointments WHERE organization_id = get_user_organization_id(auth.uid())));

-- ORGANIZATIONS
DROP POLICY IF EXISTS "Users can view their organization" ON public.organizations;
CREATE POLICY "Users can view their organization" ON public.organizations FOR SELECT TO authenticated USING (id = get_user_organization_id(auth.uid()));

DROP POLICY IF EXISTS "Users can update their organization" ON public.organizations;
CREATE POLICY "Users can update their organization" ON public.organizations FOR UPDATE TO authenticated
  USING (id = get_user_organization_id(auth.uid()))
  WITH CHECK (id = get_user_organization_id(auth.uid()));

-- APP LOGS
DROP POLICY IF EXISTS "Admins can view org logs" ON public.app_logs;
CREATE POLICY "Admins can view org logs" ON public.app_logs FOR SELECT TO authenticated
  USING (organization_id = get_user_organization_id(auth.uid()) AND has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Authenticated users can insert own logs" ON public.app_logs;
CREATE POLICY "Authenticated users can insert own logs" ON public.app_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND (organization_id IS NULL OR organization_id = get_user_organization_id(auth.uid())));

-- USER ROLES
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

-- SUPER ADMINS
DROP POLICY IF EXISTS "Super admins can read own record" ON public.super_admins;
CREATE POLICY "Super admins can read own record" ON public.super_admins FOR SELECT TO authenticated USING (auth.uid() = id);

-- ============================================================
-- FIX 3: Feedback INSERT - keep open but restrict to anon+authenticated
-- The feedback table is intentionally public for the landing page form,
-- but the WITH CHECK (true) on INSERT is acceptable for a feedback form.
-- We just ensure the SELECT is properly locked down.
-- ============================================================
DROP POLICY IF EXISTS "Anyone can submit feedback" ON public.feedback;
CREATE POLICY "Anyone can submit feedback" ON public.feedback FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Service role can read feedback" ON public.feedback;
CREATE POLICY "Service role can read feedback" ON public.feedback FOR SELECT TO authenticated USING (false);
