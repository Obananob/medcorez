import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, differenceInMinutes } from "date-fns";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Activity,
  Plus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  LineChart as LineChartIcon,
  Loader2,
  StopCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { toast } from "sonner";

const MONITORING_TYPES = [
  "Urinary catheter output",
  "NGT feeding",
  "Surgical drain",
  "IV fluid / infusion",
  "Electrolyte correction infusion",
  "Blood transfusion",
  "Wound care",
  "Pressure-area repositioning",
  "Neurological observation",
  "Seizure watch",
  "Blood glucose & insulin",
  "Vital signs chart",
  "Intake & output",
];

export default function InpatientMonitoring() {
  const { profile, user } = useAuth();
  const orgId = profile?.organization_id || null;
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialPatientId = searchParams.get("patientId") || "";

  const [startOpen, setStartOpen] = useState(false);
  const [logPlan, setLogPlan] = useState<any>(null);
  const [chartPlan, setChartPlan] = useState<any>(null);

  const [startForm, setStartForm] = useState({
    patient_id: initialPatientId,
    start_mode: "now" as "now" | "earlier",
    started_at: "",
    monitoring_type: "Vital signs chart",
    custom_type: "",
    target_expected: "",
    check_interval_minutes: "60",
    instructions: "",
  });

  const [obsForm, setObsForm] = useState({
    value_text: "",
    numeric_value: "",
    notes: "",
  });

  const { data: patients = [] } = useQuery({
    queryKey: ["mon-patients", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data } = await supabase
        .from("patients")
        .select("id, first_name, last_name, medical_record_number")
        .eq("organization_id", orgId)
        .order("first_name");
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ["monitoring-plans", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("patient_monitoring_plans") as any)
        .select(`
          *,
          patients (id, first_name, last_name, medical_record_number),
          patient_monitoring_entries (*)
        `)
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("started_at", { ascending: false });
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const startMonitoringMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !startForm.patient_id) throw new Error("Please select a patient");
      const finalType =
        startForm.monitoring_type === "custom"
          ? startForm.custom_type.trim()
          : startForm.monitoring_type;
      if (!finalType) throw new Error("Select or enter what you are monitoring");

      const startedAt =
        startForm.start_mode === "earlier" && startForm.started_at
          ? new Date(startForm.started_at).toISOString()
          : new Date().toISOString();

      const { error } = await (supabase.from("patient_monitoring_plans") as any).insert({
        organization_id: orgId,
        patient_id: startForm.patient_id,
        monitoring_type: finalType,
        target_expected: startForm.target_expected.trim() || null,
        check_interval_minutes: Math.max(5, parseInt(startForm.check_interval_minutes, 10) || 60),
        instructions: startForm.instructions.trim() || null,
        started_at: startedAt,
        started_by: user?.id || null,
        is_active: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["monitoring-plans"] });
      setStartOpen(false);
      toast.success("Monitoring chart started");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const logEntryMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !logPlan || !obsForm.value_text.trim()) {
        throw new Error("Enter the observed value");
      }
      const parsedNum = obsForm.numeric_value.trim()
        ? parseFloat(obsForm.numeric_value)
        : !Number.isNaN(parseFloat(obsForm.value_text))
        ? parseFloat(obsForm.value_text)
        : null;

      const { error } = await (supabase.from("patient_monitoring_entries") as any).insert({
        organization_id: orgId,
        plan_id: logPlan.id,
        patient_id: logPlan.patient_id,
        recorded_by: user?.id || null,
        value_text: obsForm.value_text.trim(),
        numeric_value: parsedNum,
        notes: obsForm.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["monitoring-plans"] });
      setLogPlan(null);
      setObsForm({ value_text: "", numeric_value: "", notes: "" });
      toast.success("Observation logged");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const stopPlan = async (planId: string) => {
    const { error } = await (supabase.from("patient_monitoring_plans") as any)
      .update({ is_active: false })
      .eq("id", planId);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["monitoring-plans"] });
    toast.success("Monitoring completed");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <Activity className="h-8 w-8 text-primary" />
            Inpatient Monitoring & Charts
          </h1>
          <p className="text-muted-foreground mt-1">
            Track hourly urine output, blood glucose, infusions, neuro checks, and nursing charts
          </p>
        </div>
        <Button onClick={() => setStartOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Start Monitoring
        </Button>
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : plans.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Activity className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <p className="text-sm text-muted-foreground">No active patient monitoring charts right now.</p>
            <Button onClick={() => setStartOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Start Monitoring
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans.map((plan: any) => {
            const entries = [...(plan.patient_monitoring_entries || [])].sort((a, b) =>
              (b.recorded_at || "").localeCompare(a.recorded_at || "")
            );
            const latest = entries[0];
            const lastCheckTime = latest ? new Date(latest.recorded_at) : new Date(plan.started_at);
            const minsSince = differenceInMinutes(new Date(), lastCheckTime);
            const isDue = minsSince >= (plan.check_interval_minutes || 60);

            return (
              <Card key={plan.id} className={isDue ? "border-amber-400" : ""}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-semibold">
                        {plan.patients?.first_name} {plan.patients?.last_name}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground font-mono">
                        {plan.patients?.medical_record_number || "No MRN"}
                      </p>
                    </div>
                    <Badge
                      variant={isDue ? "destructive" : "outline"}
                      className={isDue ? "" : "text-emerald-600 border-emerald-500/30 bg-emerald-500/10"}
                    >
                      {isDue ? (
                        <>
                          <AlertTriangle className="h-3 w-3 mr-1" /> Check Due
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3 mr-1" /> On Track
                        </>
                      )}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{plan.monitoring_type}</Badge>
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Every {plan.check_interval_minutes} min
                    </span>
                    {plan.target_expected && (
                      <span className="text-xs text-muted-foreground">
                        Target: <strong>{plan.target_expected}</strong>
                      </span>
                    )}
                  </div>

                  {plan.instructions && (
                    <p className="text-xs bg-muted/40 p-2 rounded border text-muted-foreground">
                      {plan.instructions}
                    </p>
                  )}

                  {latest ? (
                    <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/20 text-sm">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Latest reading ({entries.length} total)</span>
                        <span>{formatDistanceToNow(new Date(latest.recorded_at), { addSuffix: true })}</span>
                      </div>
                      <p className="font-semibold text-foreground mt-0.5">{latest.value_text}</p>
                      {latest.notes && <p className="text-xs text-muted-foreground">{latest.notes}</p>}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-600">
                      Started {formatDistanceToNow(new Date(plan.started_at), { addSuffix: true })} — no observations logged yet.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" onClick={() => setLogPlan(plan)}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Log Observation
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setChartPlan({ ...plan, sortedEntries: [...entries].reverse() })}
                    >
                      <LineChartIcon className="h-3.5 w-3.5 mr-1" /> Chart ({entries.length})
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => stopPlan(plan.id)}>
                      <StopCircle className="h-3.5 w-3.5 mr-1" /> Stop
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Start Monitoring Modal (matches user screenshot) */}
      <Dialog open={startOpen} onOpenChange={setStartOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Start Monitoring</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <Select
                value={startForm.patient_id}
                onValueChange={(v) => setStartForm({ ...startForm, patient_id: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select patient..." /></SelectTrigger>
                <SelectContent>
                  {patients.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.first_name} {p.last_name} ({p.medical_record_number || "No MRN"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>When did this monitoring clinically start?</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={startForm.start_mode === "now" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStartForm({ ...startForm, start_mode: "now" })}
                >
                  Current date & time
                </Button>
                <Button
                  type="button"
                  variant={startForm.start_mode === "earlier" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStartForm({ ...startForm, start_mode: "earlier" })}
                >
                  Earlier date & time
                </Button>
              </div>
              {startForm.start_mode === "earlier" && (
                <Input
                  type="datetime-local"
                  value={startForm.started_at}
                  onChange={(e) => setStartForm({ ...startForm, started_at: e.target.value })}
                />
              )}
            </div>

            <div className="space-y-2">
              <Label>What are you monitoring?</Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MONITORING_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setStartForm({ ...startForm, monitoring_type: type })}
                    className={`text-left text-xs p-2.5 rounded-lg border transition-all ${
                      startForm.monitoring_type === type
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "hover:bg-muted/40"
                    }`}
                  >
                    {type}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setStartForm({ ...startForm, monitoring_type: "custom" })}
                  className={`text-left text-xs p-2.5 rounded-lg border transition-all ${
                    startForm.monitoring_type === "custom"
                      ? "border-primary bg-primary/10 text-primary font-semibold"
                      : "hover:bg-muted/40"
                  }`}
                >
                  + Something else
                </button>
              </div>
              {startForm.monitoring_type === "custom" && (
                <Input
                  value={startForm.custom_type}
                  onChange={(e) => setStartForm({ ...startForm, custom_type: e.target.value })}
                  placeholder="Specify custom monitoring parameter..."
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Target / Expected</Label>
                <Input
                  value={startForm.target_expected}
                  onChange={(e) => setStartForm({ ...startForm, target_expected: e.target.value })}
                  placeholder="e.g. > 30 ml/hr, 80-140 mg/dL"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Check every (minutes)</Label>
                <Input
                  type="number"
                  min="5"
                  value={startForm.check_interval_minutes}
                  onChange={(e) => setStartForm({ ...startForm, check_interval_minutes: e.target.value })}
                  placeholder="60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Instructions</Label>
              <Textarea
                value={startForm.instructions}
                onChange={(e) => setStartForm({ ...startForm, instructions: e.target.value })}
                placeholder="e.g., Observe every 15 minutes for the first hour, notify doctor if output < 30ml/hr..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStartOpen(false)}>Cancel</Button>
            <Button onClick={() => startMonitoringMutation.mutate()} disabled={startMonitoringMutation.isPending}>
              {startMonitoringMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Start Monitoring
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Log Observation Modal */}
      <Dialog open={!!logPlan} onOpenChange={(o) => !o && setLogPlan(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Observation — {logPlan?.monitoring_type}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Observed Value / Status *</Label>
              <Input
                value={obsForm.value_text}
                onChange={(e) => setObsForm({ ...obsForm, value_text: e.target.value })}
                placeholder="e.g., 45 ml/hr, 128 mg/dL, Dressing dry & intact"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Numeric Value (Optional — for trend chart)</Label>
              <Input
                type="number"
                step="0.1"
                value={obsForm.numeric_value}
                onChange={(e) => setObsForm({ ...obsForm, numeric_value: e.target.value })}
                placeholder="e.g., 45 or 128"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Nurse Notes</Label>
              <Textarea
                value={obsForm.notes}
                onChange={(e) => setObsForm({ ...obsForm, notes: e.target.value })}
                placeholder="Patient comfortable, no distress..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLogPlan(null)}>Cancel</Button>
            <Button onClick={() => logEntryMutation.mutate()} disabled={logEntryMutation.isPending}>
              {logEntryMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Reading
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Trend Chart & Timeline Modal */}
      <Dialog open={!!chartPlan} onOpenChange={(o) => !o && setChartPlan(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {chartPlan?.patients?.first_name} {chartPlan?.patients?.last_name} — {chartPlan?.monitoring_type}
            </DialogTitle>
          </DialogHeader>
          {chartPlan && (
            <div className="space-y-4">
              {chartPlan.sortedEntries?.some((e: any) => e.numeric_value !== null) && (
                <div className="h-52 w-full border rounded-lg p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chartPlan.sortedEntries
                        .filter((e: any) => e.numeric_value !== null)
                        .map((e: any) => ({
                          time: format(new Date(e.recorded_at), "HH:mm"),
                          value: Number(e.numeric_value),
                        }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="space-y-2">
                {chartPlan.sortedEntries?.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">No observations logged yet.</p>
                ) : (
                  [...chartPlan.sortedEntries].reverse().map((entry: any) => (
                    <div key={entry.id} className="p-3 rounded-lg border bg-muted/30 flex justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{entry.value_text}</p>
                        {entry.notes && <p className="text-xs text-muted-foreground">{entry.notes}</p>}
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        {format(new Date(entry.recorded_at), "MMM d, h:mm a")}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
