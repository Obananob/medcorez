import { useState, useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useOffline } from "@/contexts/OfflineContext";
import {
  useOrganization,
  saveLocalExtendedSettings,
} from "@/hooks/useOrganization";
import {
  COUNTRIES,
  CURRENCIES,
  TIMEZONES,
  HOSPITAL_TYPES,
  DATE_FORMATS,
  VITAL_UNIT_SYSTEMS,
  HospitalExtendedSettings,
  DEFAULT_EXTENDED_SETTINGS,
  DateFormatOption,
  VitalUnitSystem,
} from "@/constants/localization";
import {
  cacheOrganizationLogoAsDataUrl,
} from "@/lib/offlineSync";
import { kvDelete } from "@/lib/offlineDb";
import { getContrastForeground, getContrastRatioWithWhite } from "@/utils/htmlEscape";
import { extractColorsFromImageFile } from "@/utils/extractLogoColor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CAPABILITIES,
  CapabilityKey,
  DEFAULT_ROLE_PERMISSIONS,
  STAFF_ROLES,
  StaffRoleKey,
} from "@/constants/permissions";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Settings as SettingsIcon,
  Building,
  Globe,
  Save,
  Loader2,
  Camera,
  ImageIcon,
  Moon,
  Sun,
  Trash2,
  Copy,
  Check,
  FileText,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  RefreshCw,
  Database,
  AlertTriangle,
  Cross,
  BedDouble,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";

const Settings = () => {
  const { profile } = useAuth();
  const { theme, setTheme, applyBrandColor } = useTheme();
  const {
    isOnline,
    isSyncing,
    isCaching,
    pendingCount,
    conflictCount,
    lastSyncedAt,
    cacheCounts,
    syncNow,
    refreshCache,
    clearCache,
  } = useOffline();
  const {
    organization,
    settings,
    isLoading,
    logoUrl,
    updateCachedOrganization,
  } = useOrganization();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState("identity");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);
  const [showClearCacheDialog, setShowClearCacheDialog] = useState(false);
  const [extractedPalette, setExtractedPalette] = useState<string[]>([]);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [coreForm, setCoreForm] = useState({
    name: "",
    hospital_type: "hospital",
    address: "",
    contact_phone: "",
    support_email: "",
    currency_symbol: "₦",
    timezone: "Africa/Lagos",
    logo_url: "",
    primary_color: "#2E75B6",
  });

  const [extForm, setExtForm] = useState<HospitalExtendedSettings>(DEFAULT_EXTENDED_SETTINGS);

  // Sync local form state when organization/settings load
  useEffect(() => {
    if (!organization) return;
    setCoreForm({
      name: organization.name || "",
      hospital_type: organization.hospital_type || "hospital",
      address: organization.address || "",
      contact_phone: organization.contact_phone || organization.phone || "",
      support_email: organization.support_email || "",
      currency_symbol: organization.currency_symbol || "₦",
      timezone: organization.timezone || "Africa/Lagos",
      logo_url: organization.logo_url || "",
      primary_color: organization.primary_color || "#2E75B6",
    });
    setExtForm(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organization?.id, organization?.name, organization?.logo_url, organization?.primary_color]);

  const portalUrl = organization?.slug
    ? `${window.location.origin}/h/${organization.slug}/login`
    : "";

  const isValidHex = /^#[0-9A-Fa-f]{6}$/.test(coreForm.primary_color);
  const contrastRatio = isValidHex ? getContrastRatioWithWhite(coreForm.primary_color) : 21;
  const previewFg = isValidHex ? getContrastForeground(coreForm.primary_color) : "#FFFFFF";

  const copyPortalUrl = async () => {
    if (!portalUrl) return;
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopiedPortalUrl(true);
      toast.success("Staff portal URL copied");
      setTimeout(() => setCopiedPortalUrl(false), 2000);
    } catch {
      toast.error("Could not copy URL");
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.organization_id) return;

    if (!isOnline) {
      toast.error("Please connect to the internet to upload a new logo.");
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (PNG, JPG, WebP, or SVG).");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo image must be less than 2MB.");
      return;
    }

    setUploadingLogo(true);
    try {
      const orgId = profile.organization_id;
      const fileExt = (file.name.split(".").pop() || "png").toLowerCase();
      const newFilePath = `${orgId}/logo.${fileExt}`;

      // Remove previous logo files with different extensions so storage stays clean
      try {
        const { data: existingFiles } = await supabase.storage
          .from("organization-logos")
          .list(orgId);
        if (existingFiles?.length) {
          const toRemove = existingFiles
            .filter((f) => f.name.startsWith("logo.") && f.name !== `logo.${fileExt}`)
            .map((f) => `${orgId}/${f.name}`);
          if (toRemove.length > 0) {
            await supabase.storage.from("organization-logos").remove(toRemove);
          }
        }
      } catch {
        // Non-fatal cleanup
      }

      const { error: uploadError } = await supabase.storage
        .from("organization-logos")
        .upload(newFilePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("organization-logos")
        .getPublicUrl(newFilePath);

      const logoUrlWithCache = `${publicUrl}?t=${Date.now()}`;

      // Extract dominant brand colors from the uploaded logo
      const { primary: extractedPrimary, palette } = await extractColorsFromImageFile(file);
      setExtractedPalette(palette);

      const updatePayload: { logo_url: string; primary_color?: string } = {
        logo_url: logoUrlWithCache,
      };
      if (extractedPrimary) {
        updatePayload.primary_color = extractedPrimary;
      }

      const { error: updateError } = await supabase
        .from("organizations")
        .update(updatePayload)
        .eq("id", orgId);

      if (updateError) throw updateError;

      setCoreForm((prev) => ({
        ...prev,
        logo_url: logoUrlWithCache,
        ...(extractedPrimary ? { primary_color: extractedPrimary } : {}),
      }));
      if (extractedPrimary) {
        applyBrandColor(extractedPrimary);
      }
      updateCachedOrganization({
        logo_url: logoUrlWithCache,
        ...(extractedPrimary ? { primary_color: extractedPrimary } : {}),
      });
      await cacheOrganizationLogoAsDataUrl(orgId, logoUrlWithCache);
      queryClient.invalidateQueries({ queryKey: ["organization"] });
      toast.success(
        extractedPrimary
          ? `Logo uploaded & theme color (${extractedPrimary}) matched automatically`
          : "Hospital logo updated"
      );
    } catch (error: any) {
      toast.error("Failed to upload logo: " + error.message);
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = async () => {
    if (!profile?.organization_id) return;
    if (!isOnline) {
      toast.error("Please connect to the internet to remove the logo.");
      return;
    }

    setRemovingLogo(true);
    try {
      const orgId = profile.organization_id;

      // Best-effort storage cleanup
      try {
        const { data: existingFiles } = await supabase.storage
          .from("organization-logos")
          .list(orgId);
        if (existingFiles?.length) {
          const toRemove = existingFiles
            .filter((f) => f.name.startsWith("logo."))
            .map((f) => `${orgId}/${f.name}`);
          if (toRemove.length > 0) {
            await supabase.storage.from("organization-logos").remove(toRemove);
          }
        }
      } catch {
        // Non-fatal
      }

      const { error } = await supabase
        .from("organizations")
        .update({ logo_url: null })
        .eq("id", orgId);

      if (error) throw error;

      await kvDelete(`org:${orgId}:logo_data_url`);
      setCoreForm((prev) => ({ ...prev, logo_url: "" }));
      updateCachedOrganization({ logo_url: null });
      queryClient.invalidateQueries({ queryKey: ["organization"] });
      toast.success("Hospital logo removed");
    } catch (error: any) {
      toast.error("Failed to remove logo: " + error.message);
    } finally {
      setRemovingLogo(false);
    }
  };

  const handleCountryChange = (countryCode: string) => {
    const country = COUNTRIES.find((c) => c.code === countryCode);
    setExtForm((prev) => ({ ...prev, country_code: countryCode }));
    if (country) {
      setCoreForm((prev) => ({
        ...prev,
        timezone: country.defaultTimezone,
      }));
    }
  };

  const matchCurrencyToCountry = () => {
    const country = COUNTRIES.find((c) => c.code === extForm.country_code);
    if (country) {
      setCoreForm((prev) => ({ ...prev, currency_symbol: country.currency }));
      toast.success(`Currency set to ${country.currency} (${country.name})`);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.organization_id) throw new Error("No organization");
      const orgId = profile.organization_id;

      if (!coreForm.name.trim()) throw new Error("Hospital name cannot be empty");
      if (coreForm.name.length > 200) throw new Error("Hospital name is too long");
      if (coreForm.support_email && coreForm.support_email.length > 255) throw new Error("Email is too long");
      if (coreForm.contact_phone && coreForm.contact_phone.length > 30) throw new Error("Phone number is too long");
      if (!/^#[0-9A-Fa-f]{6}$/.test(coreForm.primary_color)) {
        throw new Error("Primary color must be a valid 6-digit hex code (e.g. #2E75B6)");
      }

      // Always save extended settings locally so offline mode & UI immediately reflect them
      const cleanedExt: HospitalExtendedSettings = {
        ...extForm,
        short_name: extForm.short_name.trim(),
        mrn_prefix: (extForm.mrn_prefix || "MRN").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 10) || "MRN",
        default_consultation_fee: Math.max(0, Number(extForm.default_consultation_fee) || 0),
        appointment_slot_minutes: Math.max(5, Math.min(240, Number(extForm.appointment_slot_minutes) || 30)),
        low_stock_threshold: Math.max(0, Number(extForm.low_stock_threshold) || 10),
        expiry_warning_days: Math.max(1, Number(extForm.expiry_warning_days) || 30),
      };
      saveLocalExtendedSettings(orgId, cleanedExt);

      // Apply branding immediately on this device (no reload required)
      applyBrandColor(coreForm.primary_color);

      if (!isOnline) {
        updateCachedOrganization({
          name: coreForm.name.trim(),
          hospital_type: coreForm.hospital_type,
          address: coreForm.address || null,
          contact_phone: coreForm.contact_phone || null,
          phone: coreForm.contact_phone || null,
          support_email: coreForm.support_email || null,
          currency_symbol: coreForm.currency_symbol,
          timezone: coreForm.timezone,
          primary_color: coreForm.primary_color,
          settings: cleanedExt,
        });
        return { savedOnline: false, extendedSynced: false };
      }

      // 1. Update core columns guaranteed to exist on organizations table
      const { error: coreError } = await supabase
        .from("organizations")
        .update({
          name: coreForm.name.trim(),
          hospital_type: coreForm.hospital_type,
          address: coreForm.address || null,
          contact_phone: coreForm.contact_phone || null,
          phone: coreForm.contact_phone || null,
          support_email: coreForm.support_email || null,
          currency_symbol: coreForm.currency_symbol,
          timezone: coreForm.timezone,
          primary_color: coreForm.primary_color,
        })
        .eq("id", orgId);

      if (coreError) throw coreError;

      // 2. Attempt to persist extended JSONB settings column (graceful fallback if migration not yet applied)
      let extendedSynced = true;
      const { error: extError } = await (supabase.from("organizations") as any)
        .update({ settings: cleanedExt })
        .eq("id", orgId);

      if (extError) {
        extendedSynced = false;
        console.warn("Extended settings column not yet available:", extError.message);
      }

      updateCachedOrganization({
        name: coreForm.name.trim(),
        hospital_type: coreForm.hospital_type,
        address: coreForm.address || null,
        contact_phone: coreForm.contact_phone || null,
        phone: coreForm.contact_phone || null,
        support_email: coreForm.support_email || null,
        currency_symbol: coreForm.currency_symbol,
        timezone: coreForm.timezone,
        primary_color: coreForm.primary_color,
        settings: cleanedExt,
      });

      return { savedOnline: true, extendedSynced };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["organization"] });
      if (!result.savedOnline) {
        toast.warning("Saved locally on this device. Connect to sync with all hospital devices.");
      } else if (!result.extendedSynced) {
        toast.success("Core hospital settings saved. Extended preferences saved locally until DB migration is applied.");
      } else {
        toast.success("Hospital settings saved and applied live");
      }
    },
    onError: (error: Error) => {
      toast.error("Failed to save settings: " + error.message);
    },
  });

  if (isLoading && !organization) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <SettingsIcon className="h-8 w-8 text-primary" />
            Hospital Settings
          </h1>
          <p className="text-muted-foreground mt-1">
            Customize branding, official documents, clinical defaults, and offline behavior
          </p>
        </div>
        <Button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="shrink-0"
        >
          {saveMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4 mr-2" />
              Save Changes
            </>
          )}
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-3 sm:grid-cols-6 w-full h-auto gap-1 p-1">
          <TabsTrigger value="identity" className="gap-1.5 text-xs sm:text-sm py-2">
            <Building className="h-4 w-4" />
            Branding
          </TabsTrigger>
          <TabsTrigger value="documents" className="gap-1.5 text-xs sm:text-sm py-2">
            <FileText className="h-4 w-4" />
            Documents
          </TabsTrigger>
          <TabsTrigger value="localization" className="gap-1.5 text-xs sm:text-sm py-2">
            <Globe className="h-4 w-4" />
            Locale
          </TabsTrigger>
          <TabsTrigger value="clinical" className="gap-1.5 text-xs sm:text-sm py-2">
            <SlidersHorizontal className="h-4 w-4" />
            Clinical
          </TabsTrigger>
          <TabsTrigger value="permissions" className="gap-1.5 text-xs sm:text-sm py-2">
            <ShieldCheck className="h-4 w-4" />
            Roles
          </TabsTrigger>
          <TabsTrigger value="offline" className="gap-1.5 text-xs sm:text-sm py-2">
            <Database className="h-4 w-4" />
            Offline
          </TabsTrigger>
        </TabsList>

        {/* ── Tab 1: Identity & Branding ── */}
        <TabsContent value="identity" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Hospital Identity & White-Label Branding</CardTitle>
              <CardDescription>
                Changes apply across the sidebar, login portal, browser tab, receipts, and PDF reports.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Logo Upload + Remove */}
              <div className="space-y-2">
                <Label>Hospital Logo</Label>
                <div className="flex flex-wrap items-center gap-4">
                  <div
                    className="relative w-24 h-24 rounded-xl border-2 border-dashed border-muted-foreground/25 flex items-center justify-center overflow-hidden bg-white cursor-pointer hover:border-primary/50 transition-colors"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {coreForm.logo_url || logoUrl ? (
                      <img
                        src={coreForm.logo_url || logoUrl || ""}
                        alt="Hospital Logo"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-muted-foreground" />
                    )}
                    {(uploadingLogo || removingLogo) && (
                      <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                      </div>
                    )}
                    <div className="absolute bottom-1 right-1 p-1.5 bg-primary rounded-full">
                      <Camera className="h-3 w-3 text-primary-foreground" />
                    </div>
                  </div>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                  <div className="space-y-2">
                    <div className="text-sm text-muted-foreground">
                      <p>PNG, JPG, WebP, or SVG up to 2MB.</p>
                      <p className="text-xs">Automatically cached locally for offline receipts and PDFs.</p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => logoInputRef.current?.click()}
                        disabled={uploadingLogo || !isOnline}
                      >
                        Upload Logo
                      </Button>
                      {(coreForm.logo_url || logoUrl) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={handleRemoveLogo}
                          disabled={removingLogo || !isOnline}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Official Hospital Name *</Label>
                  <Input
                    id="name"
                    value={coreForm.name}
                    onChange={(e) => setCoreForm({ ...coreForm, name: e.target.value })}
                    placeholder="City General Hospital"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="short_name">Short Display Name (Optional)</Label>
                  <Input
                    id="short_name"
                    value={extForm.short_name}
                    onChange={(e) => setExtForm({ ...extForm, short_name: e.target.value })}
                    placeholder="City General"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Used in the compact sidebar header and mobile app title.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="hospital_type">Facility Type</Label>
                  <Select
                    value={coreForm.hospital_type}
                    onValueChange={(value) => setCoreForm({ ...coreForm, hospital_type: value })}
                  >
                    <SelectTrigger id="hospital_type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HOSPITAL_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="primaryColor">Brand Primary Color</Label>
                  <div className="flex gap-2">
                    <Input
                      id="primaryColor"
                      type="color"
                      value={isValidHex ? coreForm.primary_color : "#2E75B6"}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCoreForm({ ...coreForm, primary_color: val });
                        applyBrandColor(val);
                      }}
                      className="w-14 h-10 p-1 cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={coreForm.primary_color.toUpperCase()}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCoreForm({ ...coreForm, primary_color: val });
                        if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                          applyBrandColor(val);
                        }
                      }}
                      className="flex-1 font-mono uppercase"
                      placeholder="#2E75B6"
                      maxLength={7}
                    />
                  </div>
                  {contrastRatio < 3 && (
                    <p className="text-xs text-amber-600 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Light color detected — button text switched to dark for readability.
                    </p>
                  )}
                  {extractedPalette.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-primary" />
                        Detected from your logo (click to apply):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {extractedPalette.map((hex) => {
                          const isSelected = coreForm.primary_color.toUpperCase() === hex.toUpperCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => {
                                setCoreForm((prev) => ({ ...prev, primary_color: hex }));
                                applyBrandColor(hex);
                              }}
                              className={`h-7 px-2 rounded-md border text-[11px] font-mono flex items-center gap-1.5 transition-all cursor-pointer ${
                                isSelected
                                  ? "ring-2 ring-primary ring-offset-1 border-primary"
                                  : "hover:border-foreground/40"
                              }`}
                              title={`Apply ${hex}`}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-sm border border-black/10"
                                style={{ backgroundColor: hex }}
                              />
                              {hex}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Brand Preview */}
              <div className="rounded-xl border p-4 bg-muted/30 space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Live Brand Preview
                </p>
                <div className="flex flex-wrap items-center justify-between gap-4 bg-card border rounded-lg p-3">
                  <div className="flex items-center gap-2.5">
                    {coreForm.logo_url || logoUrl ? (
                      <img
                        src={coreForm.logo_url || logoUrl || ""}
                        alt="Preview"
                        className="h-9 w-9 rounded-lg object-contain border bg-white p-0.5"
                      />
                    ) : (
                      <div
                        className="h-9 w-9 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: isValidHex ? `${coreForm.primary_color}1A` : "#2E75B61A" }}
                      >
                        <Cross
                          className="h-5 w-5"
                          style={{ color: isValidHex ? coreForm.primary_color : "#2E75B6" }}
                        />
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-sm text-foreground">
                        {extForm.short_name || coreForm.name || "Your Hospital"}
                      </p>
                      <p className="text-[11px] text-muted-foreground capitalize">
                        {coreForm.hospital_type}
                      </p>
                    </div>
                  </div>
                  <div
                    className="px-4 py-1.5 rounded-md text-xs font-medium"
                    style={{
                      backgroundColor: isValidHex ? coreForm.primary_color : "#2E75B6",
                      color: previewFg,
                    }}
                  >
                    Sample Action Button
                  </div>
                </div>
              </div>

              {/* Dedicated Portal Link */}
              {portalUrl && (
                <div className="space-y-2">
                  <Label>Dedicated Staff Login Portal</Label>
                  <div className="flex gap-2">
                    <Input value={portalUrl} readOnly className="font-mono text-xs bg-muted/40" />
                    <Button type="button" variant="outline" size="icon" onClick={copyPortalUrl}>
                      {copiedPortalUrl ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Share this URL with your staff — it displays your hospital logo and theme color.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 2: Contact & Official Documents ── */}
        <TabsContent value="documents" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Contact Details & Official Letterhead</CardTitle>
              <CardDescription>
                Printed automatically on payment receipts, medical history PDFs, and staff login slips.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="address">Physical Address</Label>
                <Textarea
                  id="address"
                  value={coreForm.address}
                  onChange={(e) => setCoreForm({ ...coreForm, address: e.target.value })}
                  placeholder="123 Medical Center Drive&#10;Lagos, Nigeria"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="phone">Main Reception Phone</Label>
                  <Input
                    id="phone"
                    value={coreForm.contact_phone}
                    onChange={(e) => setCoreForm({ ...coreForm, contact_phone: e.target.value })}
                    placeholder="+234 800 123 4567"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergency_phone">Emergency Hotline (Optional)</Label>
                  <Input
                    id="emergency_phone"
                    value={extForm.emergency_phone}
                    onChange={(e) => setExtForm({ ...extForm, emergency_phone: e.target.value })}
                    placeholder="+234 800 999 0000"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Official Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={coreForm.support_email}
                    onChange={(e) => setCoreForm({ ...coreForm, support_email: e.target.value })}
                    placeholder="info@hospital.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="website">Website (Optional)</Label>
                  <Input
                    id="website"
                    value={extForm.website}
                    onChange={(e) => setExtForm({ ...extForm, website: e.target.value })}
                    placeholder="https://www.hospital.com"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="license_number">Registration / License Number</Label>
                  <Input
                    id="license_number"
                    value={extForm.license_number}
                    onChange={(e) => setExtForm({ ...extForm, license_number: e.target.value })}
                    placeholder="HEFAMAA / RC-123456"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tax_id">Tax ID / TIN (Optional)</Label>
                  <Input
                    id="tax_id"
                    value={extForm.tax_id}
                    onChange={(e) => setExtForm({ ...extForm, tax_id: e.target.value })}
                    placeholder="TIN-00012345"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="receipt_footer">Receipt Footer Message</Label>
                <Input
                  id="receipt_footer"
                  value={extForm.receipt_footer}
                  onChange={(e) => setExtForm({ ...extForm, receipt_footer: e.target.value })}
                  placeholder="Thank you for trusting us with your care."
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="report_footer">Medical Report / PDF Disclaimer</Label>
                <Textarea
                  id="report_footer"
                  value={extForm.report_footer}
                  onChange={(e) => setExtForm({ ...extForm, report_footer: e.target.value })}
                  rows={2}
                />
              </div>

              <div className="flex items-center justify-between p-4 rounded-lg bg-muted/40 border">
                <div>
                  <p className="text-sm font-medium">Show &ldquo;Powered by MedCore&rdquo; on documents</p>
                  <p className="text-xs text-muted-foreground">
                    Turn off for 100% white-labeled receipts and patient PDFs.
                  </p>
                </div>
                <Switch
                  checked={extForm.show_powered_by}
                  onCheckedChange={(checked) => setExtForm({ ...extForm, show_powered_by: checked })}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 3: Localization ── */}
        <TabsContent value="localization" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Region, Currency & Format Preferences</CardTitle>
              <CardDescription>
                Currency is decoupled from country so facilities billing in USD or another currency can configure it freely.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Country</Label>
                  <Select value={extForm.country_code} onValueChange={handleCountryChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COUNTRIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name} ({c.currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Currency Symbol</Label>
                  <div className="flex gap-2">
                    <Select
                      value={coreForm.currency_symbol}
                      onValueChange={(value) => setCoreForm({ ...coreForm, currency_symbol: value })}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((cur) => (
                          <SelectItem key={cur.symbol} value={cur.symbol}>
                            {cur.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button type="button" variant="outline" size="sm" onClick={matchCurrencyToCountry}>
                      Match Country
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Timezone</Label>
                  <Select
                    value={coreForm.timezone}
                    onValueChange={(value) => setCoreForm({ ...coreForm, timezone: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONES.map((tz) => (
                        <SelectItem key={tz.value} value={tz.value}>
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Date Format</Label>
                  <Select
                    value={extForm.date_format}
                    onValueChange={(value) =>
                      setExtForm({ ...extForm, date_format: value as DateFormatOption })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DATE_FORMATS.map((fmt) => (
                        <SelectItem key={fmt.value} value={fmt.value}>
                          {fmt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2 max-w-sm">
                <Label>Vital Signs Unit System</Label>
                <Select
                  value={extForm.vital_units}
                  onValueChange={(value) =>
                    setExtForm({ ...extForm, vital_units: value as VitalUnitSystem })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VITAL_UNIT_SYSTEMS.map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 4: Clinical & Operational Defaults ── */}
        <TabsContent value="clinical" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Clinical & Operational Defaults</CardTitle>
              <CardDescription>
                Control numbering conventions, alert thresholds, and active hospital modules.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="mrn_prefix">MRN Prefix</Label>
                  <Input
                    id="mrn_prefix"
                    value={extForm.mrn_prefix}
                    onChange={(e) => setExtForm({ ...extForm, mrn_prefix: e.target.value.toUpperCase() })}
                    placeholder="SGH"
                    maxLength={10}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Example preview: <span className="font-mono">{extForm.mrn_prefix || "MRN"}-{new Date().getFullYear()}-0001</span>
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="default_consultation_fee">
                    Default Consultation Fee ({coreForm.currency_symbol})
                  </Label>
                  <Input
                    id="default_consultation_fee"
                    type="number"
                    min="0"
                    step="0.01"
                    value={extForm.default_consultation_fee}
                    onChange={(e) =>
                      setExtForm({ ...extForm, default_consultation_fee: parseFloat(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="appointment_slot_minutes">Appointment Slot (min)</Label>
                  <Input
                    id="appointment_slot_minutes"
                    type="number"
                    min="5"
                    max="240"
                    value={extForm.appointment_slot_minutes}
                    onChange={(e) =>
                      setExtForm({ ...extForm, appointment_slot_minutes: parseInt(e.target.value, 10) || 30 })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="low_stock_threshold">Low Stock Alert (&lt; qty)</Label>
                  <Input
                    id="low_stock_threshold"
                    type="number"
                    min="0"
                    value={extForm.low_stock_threshold}
                    onChange={(e) =>
                      setExtForm({ ...extForm, low_stock_threshold: parseInt(e.target.value, 10) || 10 })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="expiry_warning_days">Expiry Warning (days)</Label>
                  <Input
                    id="expiry_warning_days"
                    type="number"
                    min="1"
                    value={extForm.expiry_warning_days}
                    onChange={(e) =>
                      setExtForm({ ...extForm, expiry_warning_days: parseInt(e.target.value, 10) || 30 })
                    }
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <Label>Active Department Modules</Label>
                <p className="text-xs text-muted-foreground">
                  Hide unused departments from the navigation menu to keep staff workspaces focused.
                </p>

                <div className="grid gap-3">
                  <div className="flex items-center justify-between p-3.5 rounded-lg border bg-muted/30">
                    <div>
                      <p className="text-sm font-medium">Antenatal Care (ANC / Maternity)</p>
                      <p className="text-xs text-muted-foreground">Pregnancy tracking, EDD, IPTp & TT schedules</p>
                    </div>
                    <Switch
                      checked={extForm.modules.anc}
                      onCheckedChange={(checked) =>
                        setExtForm({ ...extForm, modules: { ...extForm.modules, anc: checked } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-lg border bg-muted/30">
                    <div>
                      <p className="text-sm font-medium">Laboratory Workspace</p>
                      <p className="text-xs text-muted-foreground">Sample collection, lab requests & result entry</p>
                    </div>
                    <Switch
                      checked={extForm.modules.lab}
                      onCheckedChange={(checked) =>
                        setExtForm({ ...extForm, modules: { ...extForm.modules, lab: checked } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-lg border bg-muted/30">
                    <div>
                      <p className="text-sm font-medium">Pharmacy & Inventory</p>
                      <p className="text-xs text-muted-foreground">Dispensing queue, stock tracking & expiry alerts</p>
                    </div>
                    <Switch
                      checked={extForm.modules.pharmacy}
                      onCheckedChange={(checked) =>
                        setExtForm({ ...extForm, modules: { ...extForm.modules, pharmacy: checked } })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-lg border border-dashed bg-muted/10">
                    <div className="flex items-center gap-2.5">
                      <BedDouble className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          Wards, Beds & Inpatient Charts
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Reserved for upcoming admission & bed availability module
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px]">Coming Next</Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 5: Role Permissions Matrix ── */}
        <TabsContent value="permissions" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    Staff Role Access Matrix
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Configure what each role can access in your hospital (useful when staff handle multiple duties). Admins always have full access.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExtForm((prev) => ({
                      ...prev,
                      role_permissions: DEFAULT_ROLE_PERMISSIONS,
                    }))
                  }
                >
                  Reset Defaults
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/40 border-b">
                      <th className="text-left p-3 font-medium">Module / Capability</th>
                      {STAFF_ROLES.map((r) => (
                        <th key={r.key} className="text-center p-3 font-medium text-xs whitespace-nowrap">
                          {r.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {CAPABILITIES.map((cap) => (
                      <tr key={cap.key} className="hover:bg-muted/20">
                        <td className="p-3">
                          <p className="font-medium text-xs sm:text-sm">{cap.label}</p>
                          <p className="text-[11px] text-muted-foreground">{cap.description}</p>
                        </td>
                        {STAFF_ROLES.map((r) => {
                          const list = extForm.role_permissions?.[r.key as StaffRoleKey] || [];
                          const checked = list.includes(cap.key as CapabilityKey);
                          return (
                            <td key={r.key} className="p-3 text-center">
                              <div className="flex justify-center">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(val) => {
                                    const nextForRole = val
                                      ? Array.from(new Set([...list, cap.key]))
                                      : list.filter((c) => c !== cap.key);
                                    setExtForm((prev) => ({
                                      ...prev,
                                      role_permissions: {
                                        ...prev.role_permissions,
                                        [r.key]: nextForRole,
                                      },
                                    }));
                                  }}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted-foreground mt-3">
                Click <strong>Save Changes</strong> above to apply updated permissions across your facility.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 6: Offline & Device Preferences ── */}
        <TabsContent value="offline" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {isOnline ? (
                      <Wifi className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <WifiOff className="h-5 w-5 text-amber-600" />
                    )}
                    Offline & Sync Status
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Keep patient records, schedules, and vitals available even during internet outages.
                  </CardDescription>
                </div>
                <Badge variant={isOnline ? "default" : "secondary"} className={isOnline ? "bg-emerald-600" : ""}>
                  {isOnline ? "Online" : "Offline"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-muted/40 border">
                  <p className="text-[11px] text-muted-foreground">Cached Patients</p>
                  <p className="text-xl font-bold">{cacheCounts.patients ?? 0}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border">
                  <p className="text-[11px] text-muted-foreground">Cached Visits</p>
                  <p className="text-xl font-bold">{cacheCounts.appointments ?? 0}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border">
                  <p className="text-[11px] text-muted-foreground">Queued Uploads</p>
                  <p className="text-xl font-bold text-primary">{pendingCount}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border">
                  <p className="text-[11px] text-muted-foreground">Sync Conflicts</p>
                  <p className={`text-xl font-bold ${conflictCount > 0 ? "text-destructive" : ""}`}>
                    {conflictCount}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-muted/30 border">
                <div className="text-sm">
                  <p className="font-medium">Last Offline Snapshot</p>
                  <p className="text-xs text-muted-foreground">
                    {lastSyncedAt
                      ? `${formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true })} (${new Date(lastSyncedAt).toLocaleString()})`
                      : "Not cached on this device yet"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => syncNow()}
                    disabled={!isOnline || isSyncing}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isSyncing ? "animate-spin" : ""}`} />
                    Sync Now
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => refreshCache(false)}
                    disabled={!isOnline || isCaching}
                  >
                    <Database className={`h-3.5 w-3.5 mr-1.5 ${isCaching ? "animate-pulse" : ""}`} />
                    Refresh Cache
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setShowClearCacheDialog(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Clear Cache
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {theme === "dark" ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
                Device Appearance
              </CardTitle>
              <CardDescription>
                Light/dark mode is saved per device and does not affect other hospital computers.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between p-4 rounded-lg bg-muted/40 border">
                <div className="flex items-center gap-3">
                  {theme === "dark" ? (
                    <Moon className="h-5 w-5 text-primary" />
                  ) : (
                    <Sun className="h-5 w-5 text-primary" />
                  )}
                  <div>
                    <p className="font-medium text-foreground">Dark Mode</p>
                    <p className="text-sm text-muted-foreground">
                      {theme === "dark" ? "Currently using dark theme" : "Currently using light theme"}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={theme === "dark"}
                  onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={showClearCacheDialog} onOpenChange={setShowClearCacheDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Offline Cache on This Device?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes locally cached patient records and any unsynced offline changes stored in this browser.
              {pendingCount > 0 && (
                <span className="block mt-2 font-semibold text-destructive">
                  Warning: You currently have {pendingCount} unsynced change{pendingCount === 1 ? "" : "s"} waiting to upload!
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                await clearCache();
                setShowClearCacheDialog(false);
              }}
            >
              Clear Device Cache
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Settings;
