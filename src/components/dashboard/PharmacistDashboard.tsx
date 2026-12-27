import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pill,
  Package,
  AlertTriangle,
  CheckCircle,
  Clock,
  Eye,
  TrendingDown,
  MoreHorizontal,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import { format, startOfDay, endOfDay, addDays } from "date-fns";
import { toast } from "sonner";
import { EmptyState } from "./EmptyState";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function PharmacistDashboard() {
  const today = new Date();
  const queryClient = useQueryClient();
  const { settings } = useOrganization();
  const lowStockThreshold = settings.low_stock_threshold ?? 10;
  const expiryWarningDays = settings.expiry_warning_days ?? 30;
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const { data: prescriptionQueue, isLoading: loadingQueue } = useQuery({
    queryKey: ["pharmacist-prescription-queue"],
    queryFn: async () => {
      const { data: invoices, error: invoiceError } = await supabase
        .from("invoices")
        .select(`id, appointment_id, status, appointments (id, patient_id, patients (first_name, last_name, medical_record_number))`)
        .eq("status", "paid")
        .gte("created_at", startOfDay(today).toISOString())
        .lte("created_at", endOfDay(today).toISOString());
      if (invoiceError) throw invoiceError;
      if (!invoices?.length) return [];
      const appointmentIds = invoices.filter(i => i.appointment_id).map(i => i.appointment_id as string);
      if (!appointmentIds.length) return [];
      const { data: prescriptions, error: rxError } = await supabase
        .from("prescriptions")
        .select("*")
        .in("appointment_id", appointmentIds)
        .eq("dispense_status", "pending");
      if (rxError) throw rxError;
      return (prescriptions || []).map(rx => {
        const invoice = invoices.find(i => i.appointment_id === rx.appointment_id);
        return { ...rx, patient: invoice?.appointments?.patients };
      });
    },
  });

  const { data: lowStockItems, isLoading: loadingInventory } = useQuery({
    queryKey: ["pharmacist-low-stock", lowStockThreshold],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory")
        .select("*")
        .or(`stock_quantity.lt.${lowStockThreshold},stock_quantity.is.null`)
        .order("stock_quantity", { ascending: true })
        .limit(5);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: expiringItems, isLoading: loadingExpiring } = useQuery({
    queryKey: ["pharmacist-expiring-items", expiryWarningDays],
    queryFn: async () => {
      const warningDate = addDays(today, expiryWarningDays);
      const { data, error } = await supabase
        .from("inventory")
        .select("*")
        .not("expiry_date", "is", null)
        .lte("expiry_date", warningDate.toISOString().split("T")[0])
        .gte("expiry_date", today.toISOString().split("T")[0])
        .order("expiry_date", { ascending: true })
        .limit(5);
      if (error) throw error;
      return data || [];
    },
  });

  const dispenseMutation = useMutation({
    mutationFn: async (prescriptionId: string) => {
      const { error } = await supabase.from("prescriptions").update({ dispense_status: "dispensed" }).eq("id", prescriptionId);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["pharmacist-prescription-queue"] }); toast.success("Prescription dispensed"); setDetailsOpen(false); },
    onError: (error) => { toast.error("Failed: " + error.message); },
  });

  const statCards = [
    { title: "Pending Rx", value: prescriptionQueue?.length || 0, loading: loadingQueue, icon: Clock, color: "text-warning", bgColor: "bg-warning/10" },
    { title: "Low Stock", value: lowStockItems?.length || 0, loading: loadingInventory, icon: Package, color: "text-destructive", bgColor: "bg-destructive/10" },
    { title: "Expiring Soon", value: expiringItems?.length || 0, loading: loadingExpiring, icon: AlertTriangle, color: "text-warning", bgColor: "bg-warning/10" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Pharmacy Station 💊</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage prescriptions and inventory at a glance.</p>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
        {statCards.map((stat) => (
          <Card key={stat.title} className="border-border/50 hover:shadow-md transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
              <div className="flex items-center gap-2">
                <div className={`h-8 w-8 rounded-lg ${stat.bgColor} flex items-center justify-center`}>
                  <stat.icon className={`h-4 w-4 ${stat.color}`} />
                </div>
                <span className="text-xs font-medium text-muted-foreground">{stat.title}</span>
              </div>
              <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-1">
              {stat.loading ? <Skeleton className="h-8 w-16" /> : (
                <div className="flex items-end justify-between">
                  <span className="text-2xl font-bold text-foreground">{stat.value}</span>
                  {stat.value > 0 && (
                    <Badge variant="outline" className="text-[10px] text-destructive border-destructive/30 bg-destructive/10">
                      <TrendingDown className="h-3 w-3 mr-0.5" /> Needs attention
                    </Badge>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Prescription Queue */}
        <Card className="lg:col-span-2 border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Pill className="h-4 w-4 text-primary" /> Prescription Queue
              </CardTitle>
              <Badge variant="outline" className="text-[10px]">{prescriptionQueue?.length || 0} pending</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {loadingQueue ? (
              <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : prescriptionQueue && prescriptionQueue.length > 0 ? (
              <div className="space-y-2">
                {prescriptionQueue.map((rx) => (
                  <div key={rx.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors">
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <Pill className="h-4 w-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{rx.patient?.first_name} {rx.patient?.last_name}</p>
                      <p className="text-xs text-muted-foreground">MRN: {rx.patient?.medical_record_number || "N/A"}</p>
                      <p className="text-xs font-medium text-primary">{rx.medicine_name} — {rx.dosage}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-[10px] text-success border-success/30 bg-success/10">Paid</Badge>
                      <Button size="sm" className="h-8 text-xs" onClick={() => { setSelectedPrescription(rx); setDetailsOpen(true); }}>
                        <Eye className="h-3 w-3 mr-1" /> Dispense
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={Pill} title="All Caught Up!" description="No pending prescriptions." />
            )}
          </CardContent>
        </Card>

        {/* Inventory Alerts */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" /> Inventory Alerts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h4 className="text-xs font-medium text-destructive mb-2 flex items-center gap-1.5"><AlertTriangle className="h-3 w-3" /> Low Stock</h4>
              {loadingInventory ? <Skeleton className="h-16 w-full" /> : lowStockItems && lowStockItems.length > 0 ? (
                <div className="space-y-1.5">
                  {lowStockItems.map(item => (
                    <div key={item.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-destructive/5 border border-destructive/10">
                      <span className="text-foreground truncate">{item.item_name}</span>
                      <Badge variant="destructive" className="text-[10px]">{item.stock_quantity ?? 0}</Badge>
                    </div>
                  ))}
                </div>
              ) : <p className="text-xs text-muted-foreground">All stocked ✓</p>}
            </div>
            <div>
              <h4 className="text-xs font-medium text-warning mb-2 flex items-center gap-1.5"><Clock className="h-3 w-3" /> Expiring Soon</h4>
              {loadingExpiring ? <Skeleton className="h-16 w-full" /> : expiringItems && expiringItems.length > 0 ? (
                <div className="space-y-1.5">
                  {expiringItems.map(item => (
                    <div key={item.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-warning/5 border border-warning/10">
                      <span className="text-foreground truncate">{item.item_name}</span>
                      <Badge variant="outline" className="text-[10px] border-warning text-warning">{format(new Date(item.expiry_date!), "MMM d")}</Badge>
                    </div>
                  ))}
                </div>
              ) : <p className="text-xs text-muted-foreground">Nothing expiring ✓</p>}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Prescription Details Dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Prescription Details</DialogTitle></DialogHeader>
          {selectedPrescription && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-muted/50">
                <p className="text-xs text-muted-foreground">Patient</p>
                <p className="font-semibold text-foreground">{selectedPrescription.patient?.first_name} {selectedPrescription.patient?.last_name}</p>
                <p className="text-xs text-muted-foreground">MRN: {selectedPrescription.patient?.medical_record_number || "N/A"}</p>
              </div>
              <div className="space-y-2 text-sm">
                {[["Medicine", selectedPrescription.medicine_name], ["Dosage", selectedPrescription.dosage], ["Frequency", selectedPrescription.frequency], ["Duration", selectedPrescription.duration]].map(([label, val]) => (
                  <div key={label} className="flex justify-between"><span className="text-muted-foreground">{label}</span><span className="font-medium text-foreground">{val || "N/A"}</span></div>
                ))}
                {selectedPrescription.notes && <div className="pt-2 border-t"><p className="text-xs text-muted-foreground">Notes</p><p className="text-foreground text-sm">{selectedPrescription.notes}</p></div>}
              </div>
              <Button className="w-full" onClick={() => dispenseMutation.mutate(selectedPrescription.id)} disabled={dispenseMutation.isPending}>
                <CheckCircle className="h-4 w-4 mr-2" />{dispenseMutation.isPending ? "Processing..." : "Mark as Dispensed"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
