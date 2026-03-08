import { useAuth } from "@/contexts/AuthContext";
import { ShieldAlert, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useState } from "react";

export function ImpersonationBanner() {
  const { isSuperAdmin, mockRole, setMockRole, profile } = useAuth();
  const [clearing, setClearing] = useState(false);

  if (!isSuperAdmin || !mockRole) return null;

  const handleClear = async () => {
    setClearing(true);
    const { error } = await supabase.rpc("clear_super_admin_context");
    if (!error) {
      setMockRole(null);
      toast.success("Returned to Super Admin mode");
    }
    setClearing(false);
  };

  return (
    <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-sm">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        <span className="font-medium text-amber-700 dark:text-amber-300">
          Impersonating:{" "}
          <span className="capitalize">{mockRole.replace("_", " ")}</span>
        </span>
        {profile?.organization_id && (
          <span className="text-amber-600/80 dark:text-amber-400/80 text-xs">
            — All actions affect real data in this organization
          </span>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-xs text-amber-700 hover:text-amber-900 hover:bg-amber-500/20"
        onClick={handleClear}
        disabled={clearing}
      >
        <X className="h-3 w-3 mr-1" />
        Exit
      </Button>
    </div>
  );
}
