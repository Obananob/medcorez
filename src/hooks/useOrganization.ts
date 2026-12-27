import { useEffect, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format as dateFnsFormat } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  DEFAULT_EXTENDED_SETTINGS,
  HospitalExtendedSettings,
  mergeExtendedSettings,
} from "@/constants/localization";
import { cacheOrganizationLogoAsDataUrl, getCachedLogoDataUrl, isLikelyNetworkError } from "@/lib/offlineSync";
import { kvGet, kvSet } from "@/lib/offlineDb";

const ORG_CACHE_PREFIX = "medcore_org_cache:";
const EXT_SETTINGS_PREFIX = "medcore_ext_settings:";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  hospital_type: string;
  address: string | null;
  phone: string | null;
  contact_phone: string | null;
  support_email: string | null;
  currency_symbol: string | null;
  timezone: string | null;
  primary_color: string;
  logo_url: string | null;
  status: string;
  settings?: Partial<HospitalExtendedSettings> | null;
}

export function loadLocalExtendedSettings(orgId: string): Partial<HospitalExtendedSettings> | null {
  try {
    const raw = localStorage.getItem(`${EXT_SETTINGS_PREFIX}${orgId}`);
    return raw ? (JSON.parse(raw) as Partial<HospitalExtendedSettings>) : null;
  } catch {
    return null;
  }
}

export function saveLocalExtendedSettings(orgId: string, settings: HospitalExtendedSettings): void {
  try {
    localStorage.setItem(`${EXT_SETTINGS_PREFIX}${orgId}`, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

function loadCachedOrg(orgId: string): Organization | null {
  try {
    const raw = localStorage.getItem(`${ORG_CACHE_PREFIX}${orgId}`);
    return raw ? (JSON.parse(raw) as Organization) : null;
  } catch {
    return null;
  }
}

function saveCachedOrg(org: Organization): void {
  try {
    localStorage.setItem(`${ORG_CACHE_PREFIX}${org.id}`, JSON.stringify(org));
    if (org.primary_color) {
      localStorage.setItem("medcore_brand_color", org.primary_color);
    }
  } catch {
    // Ignore quota errors
  }
}

export function useOrganization() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const orgId = profile?.organization_id || null;
  const [cachedLogoDataUrl, setCachedLogoDataUrl] = useState<string | null>(null);

  const { data: organization, isLoading, refetch } = useQuery<Organization | null>({
    queryKey: ["organization", orgId],
    queryFn: async () => {
      if (!orgId) return null;

      // Return cached snapshot immediately if offline
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const localOrg = loadCachedOrg(orgId) || (await kvGet<Organization>(`org:${orgId}:metadata`));
        return localOrg || null;
      }

      try {
        const { data, error } = await supabase
          .from("organizations")
          .select("*")
          .eq("id", orgId)
          .single();

        if (error) {
          if (isLikelyNetworkError(error)) {
            return loadCachedOrg(orgId) || (await kvGet<Organization>(`org:${orgId}:metadata`));
          }
          throw error;
        }

        const org = data as unknown as Organization;
        saveCachedOrg(org);
        kvSet(`org:${orgId}:metadata`, org).catch(() => {});

        // Cache logo as data URL in background for offline sidebar/receipts/PDFs
        if (org.logo_url) {
          cacheOrganizationLogoAsDataUrl(orgId, org.logo_url).then((dataUrl) => {
            if (dataUrl) setCachedLogoDataUrl(dataUrl);
          });
        }

        return org;
      } catch (err) {
        const fallback = loadCachedOrg(orgId) || (await kvGet<Organization>(`org:${orgId}:metadata`));
        if (fallback) return fallback;
        throw err;
      }
    },
    enabled: !!orgId,
    initialData: () => (orgId ? loadCachedOrg(orgId) || undefined : undefined),
    staleTime: 1000 * 60 * 5,
  });

  // Load cached offline logo data URL whenever orgId changes
  useEffect(() => {
    let active = true;
    if (!orgId) {
      setCachedLogoDataUrl(null);
      return;
    }
    getCachedLogoDataUrl(orgId).then((url) => {
      if (active) setCachedLogoDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [orgId, organization?.logo_url]);

  // Merge remote JSONB settings (when migrated) with local fallback cache
  const mergedSettings: HospitalExtendedSettings = mergeExtendedSettings(
    {
      ...(orgId ? loadLocalExtendedSettings(orgId) || {} : {}),
      ...(organization?.settings || {}),
    },
    organization?.currency_symbol
  );

  // Dynamically update document title & apple-mobile-web-app-title per hospital
  useEffect(() => {
    if (organization?.name) {
      document.title = `${organization.name} — HMS`;
      const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (appleTitle) {
        appleTitle.setAttribute("content", mergedSettings.short_name || organization.name);
      }
    } else {
      document.title = "MedCore — Hospital Management System";
    }
  }, [organization?.name, mergedSettings.short_name]);

  const currencySymbol = organization?.currency_symbol || "₦";
  const brandColor = organization?.primary_color || "#2E75B6";
  const contactPhone = organization?.contact_phone || organization?.phone || null;
  const displayName = mergedSettings.short_name?.trim() || organization?.name || "MedCore";
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const logoUrl = isOffline && cachedLogoDataUrl ? cachedLogoDataUrl : organization?.logo_url || cachedLogoDataUrl;

  const formatCurrency = useCallback(
    (amount: number | null | undefined) => {
      if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
        return `${currencySymbol}0.00`;
      }
      return `${currencySymbol}${Number(amount).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    },
    [currencySymbol]
  );

  const formatDate = useCallback(
    (date: Date | string | number | null | undefined) => {
      if (!date) return "—";
      try {
        return dateFnsFormat(new Date(date), mergedSettings.date_format || DEFAULT_EXTENDED_SETTINGS.date_format);
      } catch {
        return "—";
      }
    },
    [mergedSettings.date_format]
  );

  const updateCachedOrganization = useCallback(
    (partial: Partial<Organization>) => {
      if (!orgId) return;
      queryClient.setQueryData<Organization | null>(["organization", orgId], (prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...partial };
        saveCachedOrg(next);
        kvSet(`org:${orgId}:metadata`, next).catch(() => {});
        return next;
      });
    },
    [orgId, queryClient]
  );

  return {
    organization: organization ?? null,
    settings: mergedSettings,
    isLoading,
    currencySymbol,
    brandColor,
    contactPhone,
    displayName,
    logoUrl,
    cachedLogoDataUrl,
    formatCurrency,
    formatDate,
    refetch,
    updateCachedOrganization,
  };
}
