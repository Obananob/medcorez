-- Batch 3 Migration:
-- Wards & Beds, Inpatient Admissions, Patient Monitoring Plans & Entries,
-- Duty Rosters, and Staff Clock-In/Out Attendance.

-- 1. Wards
CREATE TABLE IF NOT EXISTS public.wards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  ward_type text NOT NULL DEFAULT 'general',
  floor_or_wing text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wards ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'wards' AND policyname = 'Org users can manage wards') THEN
    CREATE POLICY "Org users can manage wards" ON public.wards
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 2. Beds
CREATE TABLE IF NOT EXISTS public.beds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ward_id uuid NOT NULL REFERENCES public.wards(id) ON DELETE CASCADE,
  bed_number text NOT NULL,
  bed_category text NOT NULL DEFAULT 'GENERAL',
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ward_id, bed_number)
);

ALTER TABLE public.beds ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'beds' AND policyname = 'Org users can manage beds') THEN
    CREATE POLICY "Org users can manage beds" ON public.beds
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 3. Admissions
CREATE TABLE IF NOT EXISTS public.admissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  bed_id uuid REFERENCES public.beds(id) ON DELETE SET NULL,
  admitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  attending_doctor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admission_reason text,
  status text NOT NULL DEFAULT 'admitted' CHECK (status IN ('admitted', 'discharged')),
  admitted_at timestamptz NOT NULL DEFAULT now(),
  discharged_at timestamptz,
  discharge_notes text
);

ALTER TABLE public.admissions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'admissions' AND policyname = 'Org users can manage admissions') THEN
    CREATE POLICY "Org users can manage admissions" ON public.admissions
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 4. Inpatient Monitoring Plans
CREATE TABLE IF NOT EXISTS public.patient_monitoring_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  admission_id uuid REFERENCES public.admissions(id) ON DELETE SET NULL,
  monitoring_type text NOT NULL,
  target_expected text,
  check_interval_minutes integer NOT NULL DEFAULT 60,
  instructions text,
  started_at timestamptz NOT NULL DEFAULT now(),
  started_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.patient_monitoring_plans ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'patient_monitoring_plans' AND policyname = 'Org users can manage monitoring plans') THEN
    CREATE POLICY "Org users can manage monitoring plans" ON public.patient_monitoring_plans
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 5. Inpatient Monitoring Entries (hourly/periodic observations)
CREATE TABLE IF NOT EXISTS public.patient_monitoring_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.patient_monitoring_plans(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  value_text text NOT NULL,
  numeric_value numeric,
  notes text
);

ALTER TABLE public.patient_monitoring_entries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'patient_monitoring_entries' AND policyname = 'Org users can manage monitoring entries') THEN
    CREATE POLICY "Org users can manage monitoring entries" ON public.patient_monitoring_entries
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 6. Duty Rosters
CREATE TABLE IF NOT EXISTS public.duty_rosters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  shift_date date NOT NULL,
  shift_type text NOT NULL CHECK (shift_type IN ('morning', 'afternoon', 'night', 'on_call')),
  station text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.duty_rosters ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'duty_rosters' AND policyname = 'Org users can manage duty rosters') THEN
    CREATE POLICY "Org users can manage duty rosters" ON public.duty_rosters
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;

-- 7. Staff Attendance (Clock-In / Clock-Out)
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz,
  shift_type text,
  notes text
);

ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'staff_attendance' AND policyname = 'Org users can manage staff attendance') THEN
    CREATE POLICY "Org users can manage staff attendance" ON public.staff_attendance
    FOR ALL TO authenticated
    USING (organization_id = public.get_user_organization_id(auth.uid()))
    WITH CHECK (organization_id = public.get_user_organization_id(auth.uid()));
  END IF;
END $$;
