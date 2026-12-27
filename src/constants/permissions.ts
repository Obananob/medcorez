export type StaffRoleKey =
  | "doctor"
  | "nurse"
  | "receptionist"
  | "pharmacist"
  | "lab_scientist";

export type CapabilityKey =
  | "patients_manage"
  | "appointments_manage"
  | "triage_clerking"
  | "consultation_prescribe"
  | "lab_workspace"
  | "pharmacy_dispense"
  | "inventory_manage"
  | "finance_billing"
  | "wards_monitoring"
  | "roster_manage";

export type RolePermissionsMap = Record<StaffRoleKey, CapabilityKey[]>;

export const STAFF_ROLES: { key: StaffRoleKey; label: string }[] = [
  { key: "doctor", label: "Doctor" },
  { key: "nurse", label: "Nurse" },
  { key: "receptionist", label: "Receptionist" },
  { key: "pharmacist", label: "Pharmacist" },
  { key: "lab_scientist", label: "Lab Scientist" },
];

export const CAPABILITIES: { key: CapabilityKey; label: string; description: string }[] = [
  { key: "patients_manage", label: "Patients", description: "Register, view & edit patient records" },
  { key: "appointments_manage", label: "Appointments", description: "Book & manage clinic appointments" },
  { key: "triage_clerking", label: "Triage & Clerking", description: "Record vitals & clinical clerking" },
  { key: "consultation_prescribe", label: "Consultations", description: "Diagnose & write prescriptions" },
  { key: "lab_workspace", label: "Lab Workspace", description: "Collect samples & enter lab results" },
  { key: "pharmacy_dispense", label: "Pharmacy Dispense", description: "Dispense paid prescriptions" },
  { key: "inventory_manage", label: "Inventory", description: "Add/edit medicines & stock levels" },
  { key: "finance_billing", label: "Finance & Billing", description: "View invoices & process payments" },
  { key: "wards_monitoring", label: "Wards & Monitoring", description: "Admit patients, beds & charts" },
  { key: "roster_manage", label: "Manage Roster", description: "Create & edit staff duty schedules" },
];

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsMap = {
  doctor: ["patients_manage", "triage_clerking", "consultation_prescribe", "wards_monitoring"],
  nurse: ["patients_manage", "triage_clerking", "wards_monitoring"],
  receptionist: ["patients_manage", "appointments_manage", "finance_billing"],
  pharmacist: ["pharmacy_dispense", "inventory_manage"],
  lab_scientist: ["lab_workspace"],
};

export function mergeRolePermissions(
  raw?: Partial<RolePermissionsMap> | null
): RolePermissionsMap {
  return {
    doctor: raw?.doctor || DEFAULT_ROLE_PERMISSIONS.doctor,
    nurse: raw?.nurse || DEFAULT_ROLE_PERMISSIONS.nurse,
    receptionist: raw?.receptionist || DEFAULT_ROLE_PERMISSIONS.receptionist,
    pharmacist: raw?.pharmacist || DEFAULT_ROLE_PERMISSIONS.pharmacist,
    lab_scientist: raw?.lab_scientist || DEFAULT_ROLE_PERMISSIONS.lab_scientist,
  };
}
