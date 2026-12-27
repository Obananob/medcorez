import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ClipboardCheck,
  UserPlus,
  Clock,
  Calendar,
  CheckCircle,
  Users,
  MoreHorizontal,
  TrendingUp,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { cacheGetTable } from "@/lib/offlineDb";
import { generateOfflineId, generateTempMRN, isLikelyNetworkError } from "@/lib/offlineSync";
import { format, startOfDay, endOfDay, differenceInMinutes } from "date-fns";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "./EmptyState";
import { PatientForm, PatientFormData } from "@/components/PatientForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ReceptionistDashboard() {
  const today = new Date();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const { isOnline, queueMutation } = useOffline();
  const orgId = profile?.organization_id || null;
  const [registerOpen, setRegisterOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<PatientFormData>({
    first_name: "", last_name: "", dob: "", gender: "", phone: "", emergency_contact: "", allergies: "", avatar_url: "",
  });

  const handleRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setIsSubmitting(true);

    const payload = {
      first_name: formData.first_name,
      last_name: formData.last_name,
      dob: formData.dob || null,
      gender: formData.gender || null,
      phone: formData.phone || null,
      emergency_contact: formData.emergency_contact || null,
      allergies: formData.allergies || null,
      avatar_url: formData.avatar_url || null,
      organization_id: orgId,
    };

    const saveOffline = async () => {
      const tempId = generateOfflineId();
      const tempMrn = generateTempMRN();
      await queueMutation({
        table: "patients",
        operation: "insert",
        record_id: tempId,
        payload: { ...payload, medical_record_number: tempMrn },
        optimisticRow: { ...payload, id: tempId, medical_record_number: tempMrn, created_at: new Date().toISOString() },
        label: `Walk-in patient: ${formData.first_name} ${formData.last_name}`,
        meta: { needsMrn: true },
      });
      toast.info(`Patient saved offline (${tempMrn}). Official MRN will be assigned on sync.`);
    };

    try {
      if (!isOnline) {
        await saveOffline();
      } else {
        // Generate official MRN (fixes MRN bypass bug on Reception Desk!)
        const { data: mrn, error: mrnError } = await (supabase.rpc as any)("generate_mrn", {
          org_id: orgId,
        });
        if (mrnError) throw mrnError;

        const { error } = await supabase
          .from("patients")
          .insert({ ...payload, medical_record_number: mrn });
        if (error) throw error;
        toast.success(`Patient registered (MRN: ${mrn})`);
      }
      setRegisterOpen(false);
      setFormData({ first_name: "", last_name: "", dob: "", gender: "", phone: "", emergency_contact: "", allergies: "", avatar_url: "" });
      queryClient.invalidateQueries({ queryKey: ["receptionist-today-schedule"] });
      queryClient.invalidateQueries({ queryKey: ["patients"] });
    } catch (error: any) {
      if (isLikelyNetworkError(error)) {
        await saveOffline();
        setRegisterOpen(false);
        setFormData({ first_name: "", last_name: "", dob: "", gender: "", phone: "", emergency_contact: "", allergies: "", avatar_url: "" });
      } else {
        toast.error("Failed: " + error.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const { data: todaySchedule, isLoading: loadingSchedule } = useQuery({
    queryKey: ["receptionist-today-schedule", orgId],
    queryFn: async () => {
      const start = startOfDay(today).toISOString();
      const end = endOfDay(today).toISOString();
      const loadCached = async () => {
        if (!orgId) return [];
        const all = await cacheGetTable<any>(orgId, "appointments");
        return all
          .filter((a) => a.appointment_date >= start && a.appointment_date <= end)
          .sort((a, b) => (a.appointment_date || "").localeCompare(b.appointment_date || ""));
      };

      if (!isOnline) return loadCached();

      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(`id, appointment_date, reason_for_visit, status, created_at, patients (id, first_name, last_name, medical_record_number, phone)`)
          .gte("appointment_date", start)
          .lte("appointment_date", end)
          .order("appointment_date", { ascending: true });
        if (error) {
          if (isLikelyNetworkError(error)) return loadCached();
          throw error;
        }
        return data || [];
      } catch (err) {
        if (isLikelyNetworkError(err)) return loadCached();
        throw err;
      }
    },
  });

  const stats = {
    totalArrivals: todaySchedule?.filter(a => a.status !== "scheduled").length || 0,
    scheduled: todaySchedule?.filter(a => a.status === "scheduled").length || 0,
    checkedIn: todaySchedule?.filter(a => ["waiting", "in_progress", "completed"].includes(a.status || "")).length || 0,
  };

  const averageWaitTime = (() => {
    const waiting = todaySchedule?.filter(a => ["waiting", "in_progress", "completed"].includes(a.status || "")) || [];
    if (!waiting.length) return 0;
    const total = waiting.reduce((acc, apt) => acc + Math.min(Math.max(0, differenceInMinutes(new Date(), new Date(apt.appointment_date))), 120), 0);
    return Math.round(total / waiting.length);
  })();

  const getStatusColor = (status: string | null) => {
    switch (status) {
      case "scheduled": return "text-primary border-primary/30 bg-primary/10";
      case "waiting": return "text-warning border-warning/30 bg-warning/10";
      case "in_progress": return "text-accent-foreground border-accent bg-accent";
      case "completed": return "text-success border-success/30 bg-success/10";
      default: return "text-muted-foreground";
    }
  };

  const statCards = [
    { title: "Total Arrivals", value: stats.totalArrivals, icon: Users, color: "text-primary", bgColor: "bg-primary/10" },
    { title: "Awaiting Arrival", value: stats.scheduled, icon: Clock, color: "text-warning", bgColor: "bg-warning/10" },
    { title: "Checked In", value: stats.checkedIn, icon: CheckCircle, color: "text-success", bgColor: "bg-success/10" },
    { title: "Avg. Wait", value: `${averageWaitTime} min`, icon: Clock, color: "text-muted-foreground", bgColor: "bg-muted" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Reception Desk 🏥</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage patient arrivals and appointments.</p>
        </div>
        <Button onClick={() => setRegisterOpen(true)}>
          <UserPlus className="h-4 w-4 mr-2" /> Register Patient
        </Button>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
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
              {loadingSchedule ? <Skeleton className="h-8 w-16" /> : (
                <span className="text-2xl font-bold text-foreground">{stat.value}</span>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Today's Schedule */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" /> Today's Schedule
            </CardTitle>
            <Badge variant="outline" className="text-[10px]">{todaySchedule?.length || 0} total</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loadingSchedule ? (
            <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
          ) : todaySchedule && todaySchedule.length > 0 ? (
            <div className="space-y-2">
              {todaySchedule.map((apt) => (
                <div key={apt.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors">
                  <div className="text-center min-w-[50px]">
                    <p className="text-sm font-bold text-foreground">{format(new Date(apt.appointment_date), "h:mm")}</p>
                    <p className="text-[10px] text-muted-foreground">{format(new Date(apt.appointment_date), "a")}</p>
                  </div>
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-xs font-semibold text-primary">{apt.patients?.first_name?.[0]}{apt.patients?.last_name?.[0]}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{apt.patients?.first_name} {apt.patients?.last_name}</p>
                    <p className="text-xs text-muted-foreground truncate">MRN: {apt.patients?.medical_record_number || "N/A"}{apt.patients?.phone && ` • ${apt.patients.phone}`}</p>
                    <p className="text-xs text-muted-foreground truncate">{apt.reason_for_visit || "General Consultation"}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="outline" className={`text-[10px] ${getStatusColor(apt.status)}`}>{apt.status}</Badge>
                    {apt.status === "scheduled" && (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate(`/patients/${apt.patients?.id}`)}>
                        <ClipboardCheck className="h-3 w-3 mr-1" /> View
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Calendar} title="No Appointments Today" description="The schedule is clear." />
          )}
        </CardContent>
      </Card>

      <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Register New Patient</DialogTitle></DialogHeader>
          <PatientForm formData={formData} setFormData={setFormData} onSubmit={handleRegisterPatient} onCancel={() => setRegisterOpen(false)} isLoading={isSubmitting} submitLabel="Register Patient" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
