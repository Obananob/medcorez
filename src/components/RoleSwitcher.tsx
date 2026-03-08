import { useAuth } from "@/contexts/AuthContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ShieldAlert, Building2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const ROLES = [
  "admin",
  "doctor",
  "nurse",
  "pharmacist",
  "receptionist",
  "lab_scientist",
];

interface Hospital {
  id: string;
  name: string;
}

export function RoleSwitcher() {
  const { isSuperAdmin, mockRole, setMockRole, profile, user } = useAuth();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedOrg, setSelectedOrg] = useState<string | null>(
    profile?.organization_id || null
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    // Fetch hospitals for the org picker
    supabase.rpc("get_super_admin_hospitals").then(({ data }) => {
      if (data && Array.isArray(data)) {
        setHospitals(data.map((h: any) => ({ id: h.id, name: h.name })));
      }
    });
  }, [isSuperAdmin]);

  // Sync selectedOrg with profile
  useEffect(() => {
    if (profile?.organization_id) {
      setSelectedOrg(profile.organization_id);
    }
  }, [profile?.organization_id]);

  if (!isSuperAdmin) return null;

  const handleOrgChange = async (orgId: string) => {
    if (orgId === "none") {
      // Clear impersonation
      setLoading(true);
      const { error } = await supabase.rpc("clear_super_admin_context");
      if (error) {
        toast.error("Failed to clear context");
        setLoading(false);
        return;
      }
      setSelectedOrg(null);
      setMockRole(null);
      setLoading(false);
      return;
    }
    setSelectedOrg(orgId);
    // If a role is already selected, apply the context
    if (mockRole) {
      await applyContext(orgId, mockRole);
    }
  };

  const handleRoleChange = async (role: string) => {
    if (role === "none") {
      setLoading(true);
      const { error } = await supabase.rpc("clear_super_admin_context");
      if (error) {
        toast.error("Failed to clear context");
        setLoading(false);
        return;
      }
      setMockRole(null);
      setSelectedOrg(null);
      setLoading(false);
      return;
    }
    if (!selectedOrg) {
      toast.error("Please select a hospital first");
      return;
    }
    await applyContext(selectedOrg, role);
  };

  const applyContext = async (orgId: string, role: string) => {
    setLoading(true);
    const { error } = await supabase.rpc("set_super_admin_context", {
      target_org_id: orgId,
      target_role: role,
    });
    if (error) {
      toast.error("Failed to set context: " + error.message);
      setLoading(false);
      return;
    }
    setMockRole(role);
    setLoading(false);
    toast.success(`Now impersonating ${role.replace("_", " ")} role`);
  };

  const selectedHospitalName = hospitals.find(
    (h) => h.id === selectedOrg
  )?.name;

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center text-xs text-muted-foreground bg-primary/10 px-2 py-1.5 flex-row gap-1 border border-primary/20 rounded-md">
        <ShieldAlert className="w-3 h-3 text-primary animate-pulse" />
        <span className="hidden sm:inline font-medium text-primary">
          Impersonate:
        </span>
      </div>

      {/* Hospital Picker */}
      <Select
        value={selectedOrg || "none"}
        onValueChange={handleOrgChange}
        disabled={loading}
      >
        <SelectTrigger className="w-[160px] h-8 text-xs border-primary/20 bg-primary/5">
          <Building2 className="h-3 w-3 mr-1 text-muted-foreground" />
          <SelectValue placeholder="Select Hospital" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none" className="font-semibold text-primary">
            No Hospital
          </SelectItem>
          {hospitals.map((h) => (
            <SelectItem key={h.id} value={h.id} className="text-xs">
              {h.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Role Picker */}
      <Select
        value={mockRole || "none"}
        onValueChange={handleRoleChange}
        disabled={loading || !selectedOrg}
      >
        <SelectTrigger className="w-[130px] h-8 text-xs border-primary/20 bg-primary/5">
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <SelectValue placeholder="Select Role" />
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none" className="font-semibold text-primary">
            Original Role
          </SelectItem>
          {ROLES.map((role) => (
            <SelectItem key={role} value={role} className="capitalize">
              {role.replace("_", " ")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
