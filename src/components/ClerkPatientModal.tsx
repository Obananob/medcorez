import { useEffect, useState } from "react";
import { differenceInMonths, differenceInYears } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { isLikelyNetworkError } from "@/lib/offlineSync";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ClinicalMediaPanel } from "@/components/ClinicalMediaPanel";
import { ClipboardList, Loader2, Plus, Trash2, Send } from "lucide-react";
import { toast } from "sonner";

export interface ClerkingAppointment {
  id: string;
  patients: {
    id: string;
    first_name: string;
    last_name: string;
    dob: string | null;
    gender: string | null;
    phone: string | null;
    occupation?: string | null;
    religion?: string | null;
  } | null;
}

interface ComplaintItem {
  complaint: string;
  duration: string;
}

interface ClerkPatientModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appointment: ClerkingAppointment | null;
  onSuccess: () => void;
}

export function formatDetailedAge(dob: string | null | undefined): string {
  if (!dob) return "N/A";
  const birth = new Date(dob);
  const now = new Date();
  const years = differenceInYears(now, birth);
  const months = differenceInMonths(now, birth) % 12;
  if (years < 1) {
    const totalMonths = Math.max(0, differenceInMonths(now, birth));
    return `${totalMonths} mo${totalMonths === 1 ? "" : "s"}`;
  }
  if (years < 5) {
    return months > 0 ? `${years} yr${years === 1 ? "" : "s"} ${months} mo${months === 1 ? "" : "s"}` : `${years} yr${years === 1 ? "" : "s"}`;
  }
  return `${years} yrs`;
}

export function ClerkPatientModal({
  open,
  onOpenChange,
  appointment,
  onSuccess,
}: ClerkPatientModalProps) {
  const { profile, user } = useAuth();
  const { isOnline } = useOffline();
  const [saving, setSaving] = useState(false);
  const [existingVitalId, setExistingVitalId] = useState<string | null>(null);

  const [occupation, setOccupation] = useState("");
  const [religion, setReligion] = useState("");
  const [complaints, setComplaints] = useState<ComplaintItem[]>([
    { complaint: "", duration: "" },
    { complaint: "", duration: "" },
    { complaint: "", duration: "" },
  ]);
  const [hpc, setHpc] = useState("");
  const [pmsh, setPmsh] = useState("");
  const [poh, setPoh] = useState("");
  const [familyHistory, setFamilyHistory] = useState("");
  const [socialHistory, setSocialHistory] = useState("");
  const [ros, setRos] = useState("");
  const [exam, setExam] = useState({
    general: "",
    cns: "",
    cvs: "",
    chest: "",
    abd: "",
    pelvic: "",
    mss: "",
  });
  const [investigations, setInvestigations] = useState("");
  const [vitals, setVitals] = useState({
    temperature: "",
    heart_rate: "",
    respiratory_rate: "",
    weight_kg: "",
    height_cm: "",
    bp_systolic: "",
    bp_diastolic: "",
  });

  const patient = appointment?.patients;
  const isFemale = patient?.gender?.toLowerCase() === "female";

  useEffect(() => {
    if (!open || !appointment?.id) return;
    let active = true;

    // Reset defaults
    setOccupation(patient?.occupation || "");
    setReligion(patient?.religion || "");
    setComplaints([
      { complaint: "", duration: "" },
      { complaint: "", duration: "" },
      { complaint: "", duration: "" },
    ]);
    setHpc("");
    setPmsh("");
    setPoh("");
    setFamilyHistory("");
    setSocialHistory("");
    setRos("");
    setExam({ general: "", cns: "", cvs: "", chest: "", abd: "", pelvic: "", mss: "" });
    setInvestigations("");
    setVitals({
      temperature: "",
      heart_rate: "",
      respiratory_rate: "",
      weight_kg: "",
      height_cm: "",
      bp_systolic: "",
      bp_diastolic: "",
    });
    setExistingVitalId(null);

    if (!isOnline) return;

    // Load existing clerking & vitals if editing/resubmitting
    Promise.all([
      (supabase.from("clinical_clerkings") as any)
        .select("*")
        .eq("appointment_id", appointment.id)
        .maybeSingle(),
      supabase
        .from("vitals")
        .select("*")
        .eq("appointment_id", appointment.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]).then(([clerkRes, vitalRes]) => {
      if (!active) return;

      const c = clerkRes.data;
      if (c) {
        if (c.occupation) setOccupation(c.occupation);
        if (c.religion) setReligion(c.religion);
        if (Array.isArray(c.presenting_complaints) && c.presenting_complaints.length > 0) {
          setComplaints(c.presenting_complaints);
        }
        setHpc(c.history_of_presenting_complaints || "");
        setPmsh(c.past_medical_surgical_history || "");
        setPoh(c.past_obstetric_history || "");
        setFamilyHistory(c.family_history || "");
        setSocialHistory(c.social_history || "");
        setRos(c.review_of_systems || "");
        if (c.physical_exam && typeof c.physical_exam === "object") {
          setExam({
            general: c.physical_exam.general || "",
            cns: c.physical_exam.cns || "",
            cvs: c.physical_exam.cvs || "",
            chest: c.physical_exam.chest || "",
            abd: c.physical_exam.abd || "",
            pelvic: c.physical_exam.pelvic || "",
            mss: c.physical_exam.mss || "",
          });
        }
        setInvestigations(c.investigations_summary || "");
      }

      const v = vitalRes.data as any;
      if (v) {
        setExistingVitalId(v.id);
        setVitals({
          temperature: v.temperature !== null && v.temperature !== undefined ? String(v.temperature) : "",
          heart_rate: v.heart_rate !== null && v.heart_rate !== undefined ? String(v.heart_rate) : "",
          respiratory_rate:
            v.respiratory_rate !== null && v.respiratory_rate !== undefined ? String(v.respiratory_rate) : "",
          weight_kg: v.weight_kg !== null && v.weight_kg !== undefined ? String(v.weight_kg) : "",
          height_cm: v.height_cm !== null && v.height_cm !== undefined ? String(v.height_cm) : "",
          bp_systolic:
            v.blood_pressure_systolic !== null && v.blood_pressure_systolic !== undefined
              ? String(v.blood_pressure_systolic)
              : "",
          bp_diastolic:
            v.blood_pressure_diastolic !== null && v.blood_pressure_diastolic !== undefined
              ? String(v.blood_pressure_diastolic)
              : "",
        });
      }
    });

    return () => {
      active = false;
    };
  }, [open, appointment?.id, isOnline, patient?.occupation, patient?.religion]);

  const updateComplaint = (index: number, field: keyof ComplaintItem, val: string) => {
    setComplaints((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: val } : c)));
  };

  const handleSubmit = async () => {
    if (!appointment || !patient || !profile?.organization_id) return;
    if (!isOnline) {
      toast.error("Please connect to the internet to submit full clerking & attachments.");
      return;
    }

    setSaving(true);
    try {
      const cleanComplaints = complaints.filter((c) => c.complaint.trim() !== "");

      // 1. Upsert structured clerking
      const { error: clerkError } = await (supabase.from("clinical_clerkings") as any).upsert(
        {
          organization_id: profile.organization_id,
          appointment_id: appointment.id,
          patient_id: patient.id,
          clerked_by: user?.id || null,
          occupation: occupation.trim() || null,
          religion: religion.trim() || null,
          presenting_complaints: cleanComplaints,
          history_of_presenting_complaints: hpc.trim() || null,
          past_medical_surgical_history: pmsh.trim() || null,
          past_obstetric_history: poh.trim() || null,
          family_history: familyHistory.trim() || null,
          social_history: socialHistory.trim() || null,
          review_of_systems: ros.trim() || null,
          physical_exam: exam,
          investigations_summary: investigations.trim() || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "appointment_id" }
      );
      if (clerkError) throw clerkError;

      // 2. Save/update vitals (including Respiratory Rate c/m)
      const hasAnyVital = Object.values(vitals).some((v) => v.trim() !== "");
      if (hasAnyVital) {
        const vitalPayload: Record<string, any> = {
          appointment_id: appointment.id,
          temperature: vitals.temperature ? parseFloat(vitals.temperature) : null,
          heart_rate: vitals.heart_rate ? parseInt(vitals.heart_rate, 10) : null,
          respiratory_rate: vitals.respiratory_rate ? parseInt(vitals.respiratory_rate, 10) : null,
          weight_kg: vitals.weight_kg ? parseFloat(vitals.weight_kg) : null,
          height_cm: vitals.height_cm ? parseFloat(vitals.height_cm) : null,
          blood_pressure_systolic: vitals.bp_systolic ? parseInt(vitals.bp_systolic, 10) : null,
          blood_pressure_diastolic: vitals.bp_diastolic ? parseInt(vitals.bp_diastolic, 10) : null,
        };

        if (existingVitalId) {
          const { error: vErr } = await supabase.from("vitals").update(vitalPayload).eq("id", existingVitalId);
          if (vErr) throw vErr;
        } else {
          const { error: vErr } = await supabase.from("vitals").insert(vitalPayload);
          if (vErr) throw vErr;
        }
      }

      // 3. Update patient occupation/religion if provided
      if (occupation.trim() || religion.trim()) {
        await (supabase.from("patients") as any)
          .update({
            ...(occupation.trim() ? { occupation: occupation.trim() } : {}),
            ...(religion.trim() ? { religion: religion.trim() } : {}),
          })
          .eq("id", patient.id);
      }

      // 4. Move appointment into Doctor's queue ('waiting')
      const { error: aptError } = await supabase
        .from("appointments")
        .update({ status: "waiting" })
        .eq("id", appointment.id);
      if (aptError) throw aptError;

      toast.success(`Clerking sent to Doctor for ${patient.first_name} ${patient.last_name}`);
      onSuccess();
      onOpenChange(false);
    } catch (err: any) {
      if (isLikelyNetworkError(err)) {
        toast.error("Network lost while saving clerking. Please retry once connected.");
      } else {
        toast.error("Failed to save clerking: " + (err?.message || "Unknown error"));
      }
    } finally {
      setSaving(false);
    }
  };

  if (!appointment || !patient) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" />
            Clinical Clerking Sheet
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-semibold text-foreground">
              {patient.first_name} {patient.last_name}
            </span>
            <Badge variant="outline">{formatDetailedAge(patient.dob)}</Badge>
            <Badge variant="secondary" className="capitalize">
              {patient.gender || "N/A"}
            </Badge>
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="complaints" className="space-y-4">
          <TabsList className="grid grid-cols-4 w-full">
            <TabsTrigger value="complaints" className="text-xs">1. Complaints & Hx</TabsTrigger>
            <TabsTrigger value="exam" className="text-xs">2. Physical Exam</TabsTrigger>
            <TabsTrigger value="vitals" className="text-xs">3. Vitals & Labs</TabsTrigger>
            <TabsTrigger value="media" className="text-xs">4. Photos / Scans</TabsTrigger>
          </TabsList>

          {/* Tab 1: Demographics + Complaints + History */}
          <TabsContent value="complaints" className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Occupation</Label>
                <Input
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="e.g. Student, Trader, Child"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Religion</Label>
                <Input
                  value={religion}
                  onChange={(e) => setReligion(e.target.value)}
                  placeholder="e.g. Islam, Christianity"
                  className="h-9 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Presenting Complaints
                </Label>
                {complaints.length < 5 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setComplaints([...complaints, { complaint: "", duration: "" }])}
                  >
                    <Plus className="h-3 w-3 mr-1" /> Add
                  </Button>
                )}
              </div>
              <div className="space-y-2">
                {complaints.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-[24px_1fr_140px_auto] gap-2 items-center">
                    <span className="text-xs font-semibold text-muted-foreground">{idx + 1}.</span>
                    <Input
                      value={c.complaint}
                      onChange={(e) => updateComplaint(idx, "complaint", e.target.value)}
                      placeholder="e.g. Persistent coughing"
                      className="h-9 text-sm"
                    />
                    <Input
                      value={c.duration}
                      onChange={(e) => updateComplaint(idx, "duration", e.target.value)}
                      placeholder="Duration (e.g. 1wk+)"
                      className="h-9 text-sm"
                    />
                    {complaints.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setComplaints(complaints.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">History of Presenting Complaints (HPC)</Label>
              <Textarea
                value={hpc}
                onChange={(e) => setHpc(e.target.value)}
                placeholder="Onset, progression, aggravating/relieving factors..."
                rows={2}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Past Medical & Surgical History</Label>
                <Textarea value={pmsh} onChange={(e) => setPmsh(e.target.value)} rows={2} placeholder="Nil / Asthma / Prior surgery..." />
              </div>
              {isFemale && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Past Obstetric History</Label>
                  <Textarea value={poh} onChange={(e) => setPoh(e.target.value)} rows={2} placeholder="Para / LMP / Deliveries..." />
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Family History</Label>
                <Textarea value={familyHistory} onChange={(e) => setFamilyHistory(e.target.value)} rows={2} placeholder="Hypertension, Diabetes, Sickle cell..." />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Social History</Label>
                <Textarea value={socialHistory} onChange={(e) => setSocialHistory(e.target.value)} rows={2} placeholder="Living conditions, smoking, alcohol..." />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Review of Systems (ROS)</Label>
              <Textarea value={ros} onChange={(e) => setRos(e.target.value)} rows={2} placeholder="Fever, appetite, bowel/urinary habits..." />
            </div>
          </TabsContent>

          {/* Tab 2: Physical Examination */}
          <TabsContent value="exam" className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">General Examination</Label>
              <Textarea
                value={exam.general}
                onChange={(e) => setExam({ ...exam, general: e.target.value })}
                placeholder="Alert, febrile, pale, icteric, hydrated..."
                rows={2}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ["cns", "CNS (Central Nervous System)"],
                  ["cvs", "CVS (Cardiovascular)"],
                  ["chest", "Chest / Respiratory"],
                  ["abd", "Abdomen"],
                  ["pelvic", "Pelvic / Genitourinary"],
                  ["mss", "MSS (Musculoskeletal)"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label className="text-xs">{label}</Label>
                  <Input
                    value={exam[key]}
                    onChange={(e) => setExam({ ...exam, [key]: e.target.value })}
                    placeholder="Findings..."
                    className="h-9 text-sm"
                  />
                </div>
              ))}
            </div>
          </TabsContent>

          {/* Tab 3: Vital Signs & Investigations */}
          <TabsContent value="vitals" className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Temp (°C)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitals.temperature}
                  onChange={(e) => setVitals({ ...vitals, temperature: e.target.value })}
                  placeholder="38.1"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Pulse Rate — PR (b/m)</Label>
                <Input
                  type="number"
                  value={vitals.heart_rate}
                  onChange={(e) => setVitals({ ...vitals, heart_rate: e.target.value })}
                  placeholder="100"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Resp. Rate — RR (c/m)</Label>
                <Input
                  type="number"
                  value={vitals.respiratory_rate}
                  onChange={(e) => setVitals({ ...vitals, respiratory_rate: e.target.value })}
                  placeholder="25"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Weight (kg)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitals.weight_kg}
                  onChange={(e) => setVitals({ ...vitals, weight_kg: e.target.value })}
                  placeholder="11"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Height (cm)</Label>
                <Input
                  type="number"
                  value={vitals.height_cm}
                  onChange={(e) => setVitals({ ...vitals, height_cm: e.target.value })}
                  placeholder="85"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">BP (mmHg) — Optional in pediatrics</Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    value={vitals.bp_systolic}
                    onChange={(e) => setVitals({ ...vitals, bp_systolic: e.target.value })}
                    placeholder="Sys"
                  />
                  <span className="text-muted-foreground">/</span>
                  <Input
                    type="number"
                    value={vitals.bp_diastolic}
                    onChange={(e) => setVitals({ ...vitals, bp_diastolic: e.target.value })}
                    placeholder="Dia"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Initial Investigations / Rapid Tests</Label>
              <Textarea
                value={investigations}
                onChange={(e) => setInvestigations(e.target.value)}
                placeholder="e.g. Malaria RDT: Positive (+), PCV: 32%, Urinalysis: Normal..."
                rows={3}
              />
            </div>
          </TabsContent>

          {/* Tab 4: Supporting Photos & Videos */}
          <TabsContent value="media" className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Attach patient photos (e.g., eye discharge, rash, wound), scans, or short videos for the reviewing doctor.
            </p>
            <ClinicalMediaPanel patientId={patient.id} appointmentId={appointment.id} compact />
          </TabsContent>
        </Tabs>

        <DialogFooter className="pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Send className="h-4 w-4 mr-2" />
                Save Clerking & Send to Doctor
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
