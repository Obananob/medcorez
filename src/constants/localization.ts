import {
  DEFAULT_ROLE_PERMISSIONS,
  RolePermissionsMap,
  mergeRolePermissions,
} from "@/constants/permissions";

export interface CountryOption {
  code: string;
  name: string;
  currency: string;
  defaultTimezone: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: "US", name: "United States", currency: "$", defaultTimezone: "America/New_York" },
  { code: "NG", name: "Nigeria", currency: "₦", defaultTimezone: "Africa/Lagos" },
  { code: "GB", name: "United Kingdom", currency: "£", defaultTimezone: "Europe/London" },
  { code: "EU", name: "European Union", currency: "€", defaultTimezone: "Europe/Paris" },
  { code: "IN", name: "India", currency: "₹", defaultTimezone: "Asia/Kolkata" },
  { code: "JP", name: "Japan", currency: "¥", defaultTimezone: "Asia/Tokyo" },
  { code: "CA", name: "Canada", currency: "C$", defaultTimezone: "America/Toronto" },
  { code: "AU", name: "Australia", currency: "A$", defaultTimezone: "Australia/Sydney" },
  { code: "GH", name: "Ghana", currency: "₵", defaultTimezone: "Africa/Accra" },
  { code: "KE", name: "Kenya", currency: "KSh", defaultTimezone: "Africa/Nairobi" },
  { code: "ZA", name: "South Africa", currency: "R", defaultTimezone: "Africa/Johannesburg" },
];

export const CURRENCIES = [
  { symbol: "$", label: "US Dollar ($)" },
  { symbol: "₦", label: "Nigerian Naira (₦)" },
  { symbol: "£", label: "British Pound (£)" },
  { symbol: "€", label: "Euro (€)" },
  { symbol: "₹", label: "Indian Rupee (₹)" },
  { symbol: "¥", label: "Japanese Yen (¥)" },
  { symbol: "C$", label: "Canadian Dollar (C$)" },
  { symbol: "A$", label: "Australian Dollar (A$)" },
  { symbol: "₵", label: "Ghanaian Cedi (₵)" },
  { symbol: "KSh", label: "Kenyan Shilling (KSh)" },
  { symbol: "R", label: "South African Rand (R)" },
];

export const TIMEZONES = [
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Africa/Lagos", label: "West Africa Time — Lagos (WAT)" },
  { value: "Africa/Accra", label: "Greenwich Mean Time — Accra (GMT)" },
  { value: "Africa/Nairobi", label: "East Africa Time — Nairobi (EAT)" },
  { value: "Africa/Johannesburg", label: "South Africa Time (SAST)" },
  { value: "America/New_York", label: "Eastern Time (ET)" },
  { value: "America/Chicago", label: "Central Time (CT)" },
  { value: "America/Denver", label: "Mountain Time (MT)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT)" },
  { value: "America/Toronto", label: "Toronto (ET)" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "Europe/Paris", label: "Central European Time (CET)" },
  { value: "Asia/Kolkata", label: "India Standard Time (IST)" },
  { value: "Asia/Tokyo", label: "Japan Standard Time (JST)" },
  { value: "Australia/Sydney", label: "Australian Eastern Time (AET)" },
];

export const HOSPITAL_TYPES = [
  { value: "hospital", label: "General Hospital" },
  { value: "clinic", label: "Clinic / Outpatient Center" },
  { value: "maternity", label: "Maternity & Child Health" },
  { value: "specialist", label: "Specialist Center" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "laboratory", label: "Diagnostic Laboratory" },
];

export const DATE_FORMATS = [
  { value: "MMM d, yyyy", label: "Dec 26, 2026" },
  { value: "dd/MM/yyyy", label: "26/12/2026 (DD/MM/YYYY)" },
  { value: "MM/dd/yyyy", label: "12/26/2026 (MM/DD/YYYY)" },
  { value: "yyyy-MM-dd", label: "2026-12-26 (ISO)" },
] as const;

export const VITAL_UNIT_SYSTEMS = [
  { value: "metric", label: "Metric (°C, kg, cm)" },
  { value: "imperial", label: "Imperial (°F, lb, in)" },
] as const;

export type DateFormatOption = (typeof DATE_FORMATS)[number]["value"];
export type VitalUnitSystem = (typeof VITAL_UNIT_SYSTEMS)[number]["value"];

export interface HospitalModules {
  anc: boolean;
  lab: boolean;
  pharmacy: boolean;
}

export interface HospitalExtendedSettings {
  short_name: string;
  emergency_phone: string;
  website: string;
  license_number: string;
  tax_id: string;
  receipt_footer: string;
  report_footer: string;
  show_powered_by: boolean;
  country_code: string;
  date_format: DateFormatOption;
  vital_units: VitalUnitSystem;
  mrn_prefix: string;
  default_consultation_fee: number;
  appointment_slot_minutes: number;
  low_stock_threshold: number;
  expiry_warning_days: number;
  modules: HospitalModules;
  role_permissions: RolePermissionsMap;
}

export const DEFAULT_EXTENDED_SETTINGS: HospitalExtendedSettings = {
  short_name: "",
  emergency_phone: "",
  website: "",
  license_number: "",
  tax_id: "",
  receipt_footer: "Thank you for trusting us with your care.",
  report_footer: "This document is confidential and intended for authorized medical personnel only.",
  show_powered_by: false,
  country_code: "NG",
  date_format: "MMM d, yyyy",
  vital_units: "metric",
  mrn_prefix: "MRN",
  default_consultation_fee: 0,
  appointment_slot_minutes: 30,
  low_stock_threshold: 10,
  expiry_warning_days: 30,
  modules: {
    anc: true,
    lab: true,
    pharmacy: true,
  },
  role_permissions: DEFAULT_ROLE_PERMISSIONS,
};

export function mergeExtendedSettings(
  raw: Partial<HospitalExtendedSettings> | null | undefined,
  fallbackCurrency?: string | null
): HospitalExtendedSettings {
  const matchedCountry = COUNTRIES.find((c) => c.currency === fallbackCurrency);
  return {
    ...DEFAULT_EXTENDED_SETTINGS,
    country_code: matchedCountry?.code || DEFAULT_EXTENDED_SETTINGS.country_code,
    ...(raw || {}),
    modules: {
      ...DEFAULT_EXTENDED_SETTINGS.modules,
      ...(raw?.modules || {}),
    },
    role_permissions: mergeRolePermissions(raw?.role_permissions),
  };
}
