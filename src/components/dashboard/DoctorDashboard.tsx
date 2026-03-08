import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Stethoscope,
  Users,
  Clock,
  AlertTriangle,
  CheckCircle,
  Activity,
  TrendingUp,
  MoreHorizontal,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { format, startOfDay, endOfDay, differenceInYears } from "date-fns";
import { toast } from "sonner";
import { EmptyState } from "./EmptyState";

export function DoctorDashboard() {
  const today = new Date();
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [currentTime, setCurrentTime] = useState(format(new Date(), "h:mm a"));

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(format(new Date(), "h:mm a"));
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const { data: patientQueue, isLoading: loadingQueue } = useQuery({
    queryKey: ["doctor-patient-queue", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("appointments")
        .select(`id, appointment_date, reason_for_visit, status, patients (id, first_name, last_name, dob, gender, phone)`)
        .eq("doctor_id", user?.id)
        .in("status", ["waiting", "in_progress"])
        .gte("appointment_date", startOfDay(today).toISOString())
        .lte("appointment_date", endOfDay(today).toISOString())
        .order("appointment_date", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: priorityAlerts, isLoading: loadingAlerts } = useQuery({
    queryKey: ["doctor-priority-alerts", user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data: appointments, error: aptError } = await supabase
        .from("appointments")
        .select(`id, status, patients (id, first_name, last_name)`)
        .eq("doctor_id", user?.id)
        .in("status", ["waiting", "in_progress"])
        .gte("appointment_date", startOfDay(today).toISOString())
        .lte("appointment_date", endOfDay(today).toISOString());
      if (aptError) throw aptError;
      if (!appointments?.length) return [];

      const { data: vitals, error: vitalsError } = await supabase
        .from("vitals")
        .select("*")
        .in("appointment_id", appointments.map(a => a.id));
      if (vitalsError) throw vitalsError;

      const alerts: Array<{ appointmentId: string; patientName: string; alertType: string; value: string; severity: "high" | "critical" }> = [];
      vitals?.forEach(v => {
        const apt = appointments.find(a => a.id === v.appointment_id);
        if (!apt) return;
        const patientName = `${apt.patients?.first_name} ${apt.patients?.last_name}`;
        if (v.temperature && v.temperature > 38.5) {
          alerts.push({ appointmentId: apt.id, patientName, alertType: "High Fever", value: `${v.temperature}°C`, severity: v.temperature > 39.5 ? "critical" : "high" });
        }
        if (v.blood_pressure_systolic && v.blood_pressure_systolic > 140) {
          alerts.push({ appointmentId: apt.id, patientName, alertType: "High BP", value: `${v.blood_pressure_systolic}/${v.blood_pressure_diastolic} mmHg`, severity: v.blood_pressure_systolic > 180 ? "critical" : "high" });
        }
        if (v.blood_pressure_systolic && v.blood_pressure_systolic < 90) {
          alerts.push({ appointmentId: apt.id, patientName, alertType: "Low BP", value: `${v.blood_pressure_systolic}/${v.blood_pressure_diastolic} mmHg`, severity: "critical" });
        }
        if (v.heart_rate && v.heart_rate > 100) {
          alerts.push({ appointmentId: apt.id, patientName, alertType: "Elevated HR", value: `${v.heart_rate} bpm`, severity: v.heart_rate > 120 ? "critical" : "high" });
        }
      });
      return alerts;
    },
    enabled: !!user?.id,
  });

  const { data: todayStats, isLoading: loadingStats } = useQuery({
    queryKey: ["doctor-today-stats", user?.id],
    queryFn: async () => {
      if (!user?.id) return { completed: 0, pending: 0 };
      const { data, error } = await supabase
        .from("appointments")
        .select("status")
        .eq("doctor_id", user?.id)
        .gte("appointment_date", startOfDay(today).toISOString())
        .lte("appointment_date", endOfDay(today).toISOString());
      if (error) throw error;
      return {
        completed: data?.filter(a => a.status === "completed").length || 0,
        pending: data?.filter(a => a.status === "waiting" || a.status === "in_progress").length || 0,
      };
    },
    enabled: !!user?.id,
  });

  const startConsultation = async (appointmentId: string) => {
    const { error } = await supabase.from("appointments").update({ status: "in_progress" }).eq("id", appointmentId);
    if (error) { toast.error("Failed to start consultation"); return; }
    navigate(`/consultation/${appointmentId}`);
  };

  const calculateAge = (dob: string | null) => !dob ? "N/A" : differenceInYears(new Date(), new Date(dob));

  const statCards = [
    { title: "Patients Seen", value: todayStats?.completed || 0, loading: loadingStats, icon: CheckCircle, color: "text-success", bgColor: "bg-success/10" },
    { title: "In Queue", value: todayStats?.pending || 0, loading: loadingStats, icon: Clock, color: "text-warning", bgColor: "bg-warning/10" },
    { title: "Priority Alerts", value: priorityAlerts?.length || 0, loading: loadingAlerts, icon: AlertTriangle, color: "text-destructive", bgColor: "bg-destructive/10" },
    { title: "Current Time", value: currentTime, loading: false, icon: Clock, color: "text-primary", bgColor: "bg-primary/10", isText: true },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Good {new Date().getHours() < 12 ? "morning" : "afternoon"}, Dr. {profile?.first_name} 👋
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Here are your patients waiting.</p>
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
              {stat.loading ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <span className={`text-2xl font-bold text-foreground`}>{stat.value}</span>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Priority Alerts */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Priority Alerts
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loadingAlerts ? (
              <div className="space-y-3">{[1, 2].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : priorityAlerts && priorityAlerts.length > 0 ? (
              <div className="space-y-2">
                {priorityAlerts.map((alert, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border ${alert.severity === "critical" ? "bg-destructive/5 border-destructive/20" : "bg-warning/5 border-warning/20"}`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-foreground text-sm">{alert.patientName}</span>
                      <Badge variant={alert.severity === "critical" ? "destructive" : "outline"} className={`text-[10px] ${alert.severity !== "critical" ? "border-warning text-warning" : ""}`}>
                        {alert.severity}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{alert.alertType}: <span className="font-medium">{alert.value}</span></p>
                    <Button size="sm" variant="ghost" className="mt-1 h-6 text-xs px-2" onClick={() => startConsultation(alert.appointmentId)}>
                      See Patient →
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={Activity} title="No Alerts" description="All patients have normal vitals." />
            )}
          </CardContent>
        </Card>

        {/* Patient Queue */}
        <Card className="lg:col-span-2 border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                Patient Queue
              </CardTitle>
              <Badge variant="outline" className="text-[10px]">{patientQueue?.length || 0} waiting</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {loadingQueue ? (
              <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : patientQueue && patientQueue.length > 0 ? (
              <div className="space-y-2">
                {patientQueue.map((apt) => (
                  <div key={apt.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors group">
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <span className="text-sm font-semibold text-primary">{apt.patients?.first_name?.[0]}{apt.patients?.last_name?.[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{apt.patients?.first_name} {apt.patients?.last_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {calculateAge(apt.patients?.dob)} yrs • {apt.patients?.gender || "N/A"} • {format(new Date(apt.appointment_date), "h:mm a")}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{apt.reason_for_visit || "General Consultation"}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[10px] ${apt.status === "waiting" ? "text-warning border-warning/30 bg-warning/10" : "text-primary border-primary/30 bg-primary/10"}`}>
                        {apt.status === "waiting" ? "Ready" : "In Progress"}
                      </Badge>
                      <Button size="sm" className="h-8 text-xs" onClick={() => startConsultation(apt.id)}>
                        <Stethoscope className="h-3 w-3 mr-1" />
                        {apt.status === "in_progress" ? "Continue" : "Start"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={Stethoscope} title="No Patients Waiting" description="Your queue is clear. Great job!" />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
