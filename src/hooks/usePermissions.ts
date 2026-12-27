import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import {
  CapabilityKey,
  StaffRoleKey,
  mergeRolePermissions,
} from "@/constants/permissions";

export function usePermissions() {
  const { profile, isSuperAdmin } = useAuth();
  const { settings } = useOrganization();
  const role = profile?.role || "receptionist";

  const rolePermissions = mergeRolePermissions((settings as any)?.role_permissions);

  const hasCapability = (capability: CapabilityKey): boolean => {
    if (role === "admin" || isSuperAdmin) return true;
    const list = rolePermissions[role as StaffRoleKey];
    if (!list) return false;
    return list.includes(capability);
  };

  return {
    role,
    isAdmin: role === "admin" || isSuperAdmin,
    rolePermissions,
    hasCapability,
  };
}
