import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { Button } from "@/components/ui/button";
import { Clock, LogIn, LogOut, Loader2 } from "lucide-react";
import { toast } from "sonner";

export function ClockInButton() {
  const { user, profile, isSuperAdmin } = useAuth();
  const { isOnline } = useOffline();
  const queryClient = useQueryClient();
  const orgId = profile?.organization_id || null;

  const { data: activeShift } = useQuery({
    queryKey: ["my-active-shift", user?.id, orgId],
    queryFn: async () => {
      if (!user?.id || !orgId) return null;
      const { data, error } = await (supabase.from("staff_attendance") as any)
        .select("*")
        .eq("user_id", user.id)
        .eq("organization_id", orgId)
        .is("clock_out_at", null)
        .order("clock_in_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!user?.id && !!orgId && isOnline,
  });

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id || !orgId) throw new Error("Not signed into a facility");
      if (!isOnline) throw new Error("Connect to internet to clock in/out");

      if (activeShift) {
        const { error } = await (supabase.from("staff_attendance") as any)
          .update({ clock_out_at: new Date().toISOString() })
          .eq("id", activeShift.id);
        if (error) throw error;
        return "out";
      } else {
        // Determine staff_id if linked
        const { data: staffRow } = await supabase
          .from("staff")
          .select("id")
          .eq("user_id", user.id)
          .eq("organization_id", orgId)
          .maybeSingle();

        const hour = new Date().getHours();
        const shiftType = hour < 13 ? "morning" : hour < 19 ? "afternoon" : "night";

        const { error } = await (supabase.from("staff_attendance") as any).insert({
          organization_id: orgId,
          staff_id: staffRow?.id || null,
          user_id: user.id,
          shift_type: shiftType,
        });
        if (error) throw error;
        return "in";
      }
    },
    onSuccess: (mode) => {
      queryClient.invalidateQueries({ queryKey: ["my-active-shift"] });
      queryClient.invalidateQueries({ queryKey: ["staff-attendance"] });
      toast.success(
        mode === "in"
          ? `Duty resumed at ${format(new Date(), "h:mm a")}`
          : `Clocked out at ${format(new Date(), "h:mm a")}`
      );
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!orgId || isSuperAdmin) return null;

  return (
    <Button
      type="button"
      size="sm"
      variant={activeShift ? "outline" : "default"}
      className={`h-8 text-xs gap-1.5 ${
        activeShift ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10" : ""
      }`}
      onClick={() => toggleMutation.mutate()}
      disabled={toggleMutation.isPending || !isOnline}
      title={
        activeShift
          ? `On duty since ${format(new Date(activeShift.clock_in_at), "h:mm a")} — click to clock out`
          : "Click to log duty resumption time"
      }
    >
      {toggleMutation.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : activeShift ? (
        <>
          <Clock className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">On Duty ({format(new Date(activeShift.clock_in_at), "h:mm a")})</span>
          <LogOut className="h-3 w-3 ml-0.5 opacity-70" />
        </>
      ) : (
        <>
          <LogIn className="h-3.5 w-3.5" />
          <span>Resume Duty</span>
        </>
      )}
    </Button>
  );
}
