import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOffline } from "@/contexts/OfflineContext";
import { cacheGetRecord, cacheGetTable } from "@/lib/offlineDb";
import { generateOfflineId, isLikelyNetworkError } from "@/lib/offlineSync";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { 
  ArrowLeft, 
  User, 
  Thermometer, 
  Heart, 
  Plus, 
  Trash2,
  CheckCircle,
  Stethoscope,
  Pill,
  Search,
  Calendar,
  DollarSign,
  Camera,
  Image,
  AlertTriangle,
  FlaskConical,
  ClipboardList,
  Activity,
} from "lucide-react";
import { 
  getTemperatureStatus, 
  getBPStatus, 
  getHeartRateStatus,
  calculateBMI 
} from "@/utils/cdssUtils";
import { PrescriptionCamera } from "@/components/PrescriptionCamera";
import { ClinicalMediaPanel } from "@/components/ClinicalMediaPanel";
import { formatDetailedAge } from "@/components/ClerkPatientModal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import { format, differenceInYears } from "date-fns";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface Prescription {
  medicine_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  price?: number;
  image_url?: string;
}

const Consultation = () => {
  const { appointmentId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile, user } = useAuth();
  const { isOnline, queueMutation } = useOffline();
  const { currencySymbol, formatCurrency, settings } = useOrganization();
  const orgId = profile?.organization_id || null;
  
  const [diagnosis, setDiagnosis] = useState("");
  const [doctorNotes, setDoctorNotes] = useState("");
  const [consultationFee, setConsultationFee] = useState("");
  const [labTestName, setLabTestName] = useState("");
  const [labCategory, setLabCategory] = useState("Hematology");
  const [labNotes, setLabNotes] = useState("");

  // Pre-fill default consultation fee from Hospital Settings
  useEffect(() => {
    if (!consultationFee && settings.default_consultation_fee > 0) {
      setConsultationFee(String(settings.default_consultation_fee));
    }
  }, [settings.default_consultation_fee, consultationFee]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [prescriptionImageUrl, setPrescriptionImageUrl] = useState<string | null>(null);
  const [medicineOpen, setMedicineOpen] = useState(false);
  const [medicineSearch, setMedicineSearch] = useState("");
  const [newPrescription, setNewPrescription] = useState<Prescription>({
    medicine_name: "",
    dosage: "",
    frequency: "",
    duration: "",
    price: 0,
  });

  // Fetch appointment with patient and vitals (falls back to IndexedDB offline)
  const { data: appointment, isLoading } = useQuery({
    queryKey: ["consultation", appointmentId],
    queryFn: async () => {
      if (!isOnline && orgId && appointmentId) {
        return cacheGetRecord<any>(orgId, "appointments", appointmentId);
      }
      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(`
            *,
            patients (id, first_name, last_name, dob, gender, phone, allergies),
            vitals (*)
          `)
          .eq("id", appointmentId)
          .maybeSingle();
        if (error) {
          if (orgId && appointmentId && isLikelyNetworkError(error)) {
            return cacheGetRecord<any>(orgId, "appointments", appointmentId);
          }
          throw error;
        }
        return data;
      } catch (err) {
        if (orgId && appointmentId && isLikelyNetworkError(err)) {
          return cacheGetRecord<any>(orgId, "appointments", appointmentId);
        }
        throw err;
      }
    },
    enabled: !!appointmentId,
  });

  // Fetch nurse clinical clerking for this appointment
  const { data: clerking } = useQuery({
    queryKey: ["clinical-clerking", appointmentId],
    queryFn: async () => {
      if (!appointmentId) return null;
      const { data, error } = await (supabase.from("clinical_clerkings") as any)
        .select("*")
        .eq("appointment_id", appointmentId)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!appointmentId && isOnline,
  });

  // Fetch lab requests for this appointment
  const { data: visitLabRequests } = useQuery({
    queryKey: ["visit-lab-requests", appointmentId],
    queryFn: async () => {
      if (!appointmentId) return [];
      const { data, error } = await supabase
        .from("lab_requests")
        .select("*")
        .eq("appointment_id", appointmentId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return data || [];
    },
    enabled: !!appointmentId && isOnline,
  });

  const orderLabMutation = useMutation({
    mutationFn: async (override?: { testName: string; category: string }) => {
      const testName = (override?.testName || labTestName).trim();
      const category = override?.category || labCategory;
      if (!testName || !orgId || !appointment?.patients?.id || !appointmentId) {
        throw new Error("Enter a test name");
      }
      const { error } = await supabase.from("lab_requests").insert({
        organization_id: orgId,
        appointment_id: appointmentId,
        patient_id: appointment.patients.id,
        requesting_doctor_id: user?.id || null,
        test_name: testName,
        category,
        notes: labNotes.trim() || null,
        status: "pending",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["visit-lab-requests", appointmentId] });
      queryClient.invalidateQueries({ queryKey: ["lab-requests"] });
      queryClient.invalidateQueries({ queryKey: ["lab-stats"] });
      setLabTestName("");
      setLabNotes("");
      toast.success("Lab test sent to Lab Workspace");
    },
    onError: (err: any) => {
      toast.error("Failed to order lab test: " + err.message);
    },
  });

  // Fetch patient history (past appointments)
  const { data: patientHistory } = useQuery({
    queryKey: ["patient-history", appointment?.patients?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("id, appointment_date, diagnosis, status")
        .eq("patient_id", appointment?.patients?.id)
        .neq("id", appointmentId)
        .eq("status", "completed")
        .order("appointment_date", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data || [];
    },
    enabled: !!appointment?.patients?.id,
  });

  // Fetch inventory for medicine autocomplete (falls back to IndexedDB offline)
  const { data: inventoryItems } = useQuery({
    queryKey: ["inventory-medicines", orgId],
    queryFn: async () => {
      if (!isOnline && orgId) {
        const cached = await cacheGetTable<any>(orgId, "inventory");
        return cached.filter((i) => (i.stock_quantity || 0) > 0);
      }
      try {
        const { data, error } = await supabase
          .from("inventory")
          .select("id, item_name, stock_quantity, price_per_unit")
          .gt("stock_quantity", 0)
          .order("item_name");
        if (error) {
          if (orgId && isLikelyNetworkError(error)) {
            const cached = await cacheGetTable<any>(orgId, "inventory");
            return cached.filter((i) => (i.stock_quantity || 0) > 0);
          }
          throw error;
        }
        return data || [];
      } catch (err) {
        if (orgId && isLikelyNetworkError(err)) {
          const cached = await cacheGetTable<any>(orgId, "inventory");
          return cached.filter((i) => (i.stock_quantity || 0) > 0);
        }
        throw err;
      }
    },
  });

  const filteredMedicines = inventoryItems?.filter((item) =>
    item.item_name.toLowerCase().includes(medicineSearch.toLowerCase())
  ) || [];

  // Calculate total
  const medicineTotal = prescriptions.reduce((sum, p) => sum + (p.price || 0), 0);
  const consultationFeeNum = parseFloat(consultationFee) || 0;
  const totalAmount = consultationFeeNum + medicineTotal;

  // Complete consultation mutation (supports offline queueing)
  const completeMutation = useMutation({
    mutationFn: async () => {
      if (!appointmentId || !profile?.organization_id) {
        throw new Error("Missing data");
      }

      const patientLabel = `${appointment?.patients?.first_name || ""} ${appointment?.patients?.last_name || ""}`.trim() || "Patient";
      const prescriptionData = prescriptions.map((p, index) => ({
        appointment_id: appointmentId,
        organization_id: profile.organization_id!,
        medicine_name: p.medicine_name,
        dosage: p.dosage,
        frequency: p.frequency,
        duration: p.duration,
        prescription_image_url: index === 0 ? prescriptionImageUrl : null,
      }));

      if (prescriptionData.length === 0 && prescriptionImageUrl) {
        prescriptionData.push({
          appointment_id: appointmentId,
          organization_id: profile.organization_id!,
          medicine_name: "See attached image",
          dosage: "",
          frequency: "",
          duration: "",
          prescription_image_url: prescriptionImageUrl,
        });
      }

      const queueOffline = async () => {
        await queueMutation({
          table: "appointments",
          operation: "update",
          record_id: appointmentId,
          payload: {
            status: "completed",
            diagnosis,
            doctor_notes: doctorNotes,
            consultation_fee: consultationFeeNum,
          },
          label: `Consultation notes: ${patientLabel}`,
        });

        for (const rx of prescriptionData) {
          await queueMutation({
            table: "prescriptions",
            operation: "insert",
            record_id: generateOfflineId(),
            payload: rx,
            label: `Prescription: ${rx.medicine_name} (${patientLabel})`,
          });
        }

        await queueMutation({
          table: "invoices",
          operation: "insert",
          record_id: generateOfflineId(),
          payload: {
            organization_id: profile.organization_id!,
            appointment_id: appointmentId,
            total_amount: totalAmount,
            status: "unpaid",
          },
          label: `Draft invoice (${formatCurrency(totalAmount)}): ${patientLabel}`,
        });

        return { offline: true };
      };

      if (!isOnline) {
        return queueOffline();
      }

      try {
        const { error: aptError } = await supabase
          .from("appointments")
          .update({
            status: "completed",
            diagnosis,
            doctor_notes: doctorNotes,
            consultation_fee: consultationFeeNum,
          })
          .eq("id", appointmentId);

        if (aptError) throw aptError;

        if (prescriptionData.length > 0) {
          const { error: prescError } = await (supabase.from("prescriptions") as any)
            .insert(prescriptionData);
          if (prescError) throw prescError;
        }

        const { error: invoiceError } = await supabase
          .from("invoices")
          .insert({
            organization_id: profile.organization_id,
            appointment_id: appointmentId,
            total_amount: totalAmount,
            status: "unpaid",
          });

        if (invoiceError) throw invoiceError;
        return { offline: false };
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          return queueOffline();
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["doctor-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      if (res?.offline) {
        toast.info("Consultation saved offline — notes, Rx, and draft invoice will sync when online.");
      } else {
        toast.success("Consultation completed. Invoice created.");
      }
      navigate("/dashboard");
    },
    onError: (error) => {
      toast.error("Failed to complete consultation: " + error.message);
    },
  });

  const addPrescription = () => {
    if (!newPrescription.medicine_name) {
      toast.error("Please enter medicine name");
      return;
    }
    setPrescriptions([...prescriptions, newPrescription]);
    setNewPrescription({
      medicine_name: "",
      dosage: "",
      frequency: "",
      duration: "",
      price: 0,
    });
    setMedicineSearch("");
  };

  const removePrescription = (index: number) => {
    setPrescriptions(prescriptions.filter((_, i) => i !== index));
  };

  const calculateAge = (dob: string | null) => {
    if (!dob) return "N/A";
    return differenceInYears(new Date(), new Date(dob));
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Appointment not found</p>
        <Button variant="link" onClick={() => navigate("/dashboard")}>
          Back to Dashboard
        </Button>
      </div>
    );
  }

  const vitals = appointment.vitals?.[0];

  // CDSS: Get vital statuses for color coding
  const tempStatus = vitals ? getTemperatureStatus(vitals.temperature) : null;
  const bpStatus = vitals ? getBPStatus(vitals.blood_pressure_systolic, vitals.blood_pressure_diastolic) : null;
  const hrStatus = vitals ? getHeartRateStatus(vitals.heart_rate) : null;
  const bmiResult = vitals ? calculateBMI(vitals.weight_kg, vitals.height_cm) : null;

  return (
    <div className="space-y-6">
      {/* CDSS: Allergy Warning Banner */}
      {appointment.patients?.allergies && (
        <div className="flex items-center gap-3 p-4 rounded-lg bg-yellow-500/20 border-2 border-yellow-500/50">
          <AlertTriangle className="h-6 w-6 text-yellow-600 dark:text-yellow-400 flex-shrink-0" />
          <div>
            <p className="font-bold text-yellow-700 dark:text-yellow-300 text-lg">
              ⚠️ ALLERGY WARNING
            </p>
            <p className="text-yellow-600 dark:text-yellow-400 font-medium">
              Patient has allergies: <span className="font-bold">{appointment.patients.allergies}</span>
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Stethoscope className="h-6 w-6 text-primary" />
            Consultation Mode
          </h1>
          <p className="text-muted-foreground">
            {appointment.patients?.first_name} {appointment.patients?.last_name} •{" "}
            {format(new Date(appointment.appointment_date), "PPp")}
          </p>
        </div>
      </div>

      {/* Split Screen Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Side - Patient Context */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Patient Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Name</p>
                  <p className="font-medium">
                    {appointment.patients?.first_name} {appointment.patients?.last_name}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Age</p>
                  <p className="font-medium">{formatDetailedAge(appointment.patients?.dob)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Gender</p>
                  <p className="font-medium capitalize">{appointment.patients?.gender || "N/A"}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Phone</p>
                  <p className="font-medium">{appointment.patients?.phone || "N/A"}</p>
                </div>
              </div>
              {appointment.patients?.allergies && (
                <div>
                  <p className="text-sm text-muted-foreground">Allergies</p>
                  <Badge variant="destructive" className="mt-1">
                    {appointment.patients.allergies}
                  </Badge>
                </div>
              )}
              <div>
                <p className="text-sm text-muted-foreground">Reason for Visit</p>
                <p className="font-medium">{appointment.reason_for_visit || "General Consultation"}</p>
              </div>
            </CardContent>
          </Card>

          {/* Vitals Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Heart className="h-5 w-5 text-red-500" />
                Vitals
              </CardTitle>
            </CardHeader>
            <CardContent>
            {vitals ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    {/* Temperature with CDSS */}
                    <div className={`flex items-center gap-2 p-3 rounded-lg border ${tempStatus && tempStatus.level !== "normal" ? tempStatus.bgClass : "bg-muted/50 border-transparent"}`}>
                      <Thermometer className={`h-5 w-5 ${tempStatus && tempStatus.level !== "normal" ? tempStatus.colorClass : "text-orange-500"}`} />
                      <div className="flex-1">
                        <p className="text-xs text-muted-foreground">Temperature</p>
                        <div className="flex items-center gap-2">
                          <p className={`font-semibold ${tempStatus && tempStatus.level !== "normal" ? tempStatus.colorClass : ""}`}>
                            {vitals.temperature || "—"}°C
                          </p>
                          {tempStatus && tempStatus.level !== "normal" && (
                            <Badge variant="outline" className={`text-xs ${tempStatus.colorClass}`}>
                              {tempStatus.label}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* Blood Pressure with CDSS */}
                    <div className={`flex items-center gap-2 p-3 rounded-lg border ${bpStatus && bpStatus.level !== "normal" ? bpStatus.bgClass : "bg-muted/50 border-transparent"}`}>
                      <Heart className={`h-5 w-5 ${bpStatus && bpStatus.level !== "normal" ? bpStatus.colorClass : "text-red-500"}`} />
                      <div className="flex-1">
                        <p className="text-xs text-muted-foreground">Blood Pressure</p>
                        <div className="flex items-center gap-2">
                          <p className={`font-semibold ${bpStatus && bpStatus.level !== "normal" ? bpStatus.colorClass : ""}`}>
                            {vitals.blood_pressure_systolic}/{vitals.blood_pressure_diastolic || "—"} mmHg
                          </p>
                          {bpStatus && bpStatus.level !== "normal" && (
                            <Badge variant="outline" className={`text-xs ${bpStatus.colorClass}`}>
                              ⚠️ {bpStatus.label}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* Heart Rate with CDSS */}
                    <div className={`flex items-center gap-2 p-3 rounded-lg border ${hrStatus && hrStatus.level !== "normal" ? hrStatus.bgClass : "bg-muted/50 border-transparent"}`}>
                      <Heart className={`h-5 w-5 ${hrStatus && hrStatus.level !== "normal" ? hrStatus.colorClass : "text-pink-500"}`} />
                      <div className="flex-1">
                        <p className="text-xs text-muted-foreground">Heart Rate</p>
                        <div className="flex items-center gap-2">
                          <p className={`font-semibold ${hrStatus && hrStatus.level !== "normal" ? hrStatus.colorClass : ""}`}>
                            {vitals.heart_rate || "—"} bpm
                          </p>
                          {hrStatus && hrStatus.level !== "normal" && (
                            <Badge variant="outline" className={`text-xs ${hrStatus.colorClass}`}>
                              {hrStatus.label}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* Weight/BMI with CDSS */}
                    <div className={`flex items-center gap-2 p-3 rounded-lg border ${bmiResult && bmiResult.level !== "normal" ? (bmiResult.level === "critical" ? "bg-red-500/10 border-red-500/30" : "bg-orange-500/10 border-orange-500/30") : "bg-muted/50 border-transparent"}`}>
                      <User className={`h-5 w-5 ${bmiResult ? bmiResult.colorClass : "text-blue-500"}`} />
                      <div className="flex-1">
                        <p className="text-xs text-muted-foreground">Weight / BMI</p>
                        <div className="flex items-center gap-2">
                          <p className={`font-semibold ${bmiResult && bmiResult.level !== "normal" ? bmiResult.colorClass : ""}`}>
                            {vitals.weight_kg || "—"} kg
                          </p>
                          {bmiResult && (
                            <Badge variant="outline" className={`text-xs ${bmiResult.colorClass}`}>
                              BMI: {bmiResult.value} ({bmiResult.category})
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Respiratory Rate (RR c/m) */}
                    {(vitals as any).respiratory_rate && (
                      <div className="flex items-center gap-2 p-3 rounded-lg border bg-muted/50 border-transparent">
                        <Activity className="h-5 w-5 text-cyan-600" />
                        <div className="flex-1">
                          <p className="text-xs text-muted-foreground">Respiratory Rate</p>
                          <p className="font-semibold">{(vitals as any).respiratory_rate} c/m</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-4">
                  No vitals recorded yet
                </p>
              )}
            </CardContent>
          </Card>

          {/* Nurse Clinical Clerking Summary (when available) */}
          {clerking && (
            <Card className="border-primary/30 bg-primary/[0.02]">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardList className="h-5 w-5 text-primary" />
                  Nurse / Clinical Clerking Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {(clerking.occupation || clerking.religion) && (
                  <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                    {clerking.occupation && <span>Occupation: <strong className="text-foreground">{clerking.occupation}</strong></span>}
                    {clerking.religion && <span>Religion: <strong className="text-foreground">{clerking.religion}</strong></span>}
                  </div>
                )}

                {Array.isArray(clerking.presenting_complaints) && clerking.presenting_complaints.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground mb-1">Presenting Complaints</p>
                    <ul className="space-y-1">
                      {clerking.presenting_complaints.map((c: any, idx: number) => (
                        <li key={idx} className="text-sm">
                          {idx + 1}. {c.complaint} {c.duration && <span className="text-muted-foreground">({c.duration})</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {clerking.history_of_presenting_complaints && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground">HPC</p>
                    <p className="text-sm whitespace-pre-line">{clerking.history_of_presenting_complaints}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {clerking.past_medical_surgical_history && (
                    <div className="p-2 rounded bg-muted/40">
                      <span className="font-semibold block text-muted-foreground">PMH / PSH</span>
                      {clerking.past_medical_surgical_history}
                    </div>
                  )}
                  {clerking.past_obstetric_history && (
                    <div className="p-2 rounded bg-muted/40">
                      <span className="font-semibold block text-muted-foreground">Obstetric Hx</span>
                      {clerking.past_obstetric_history}
                    </div>
                  )}
                  {clerking.family_history && (
                    <div className="p-2 rounded bg-muted/40">
                      <span className="font-semibold block text-muted-foreground">Family Hx</span>
                      {clerking.family_history}
                    </div>
                  )}
                  {clerking.social_history && (
                    <div className="p-2 rounded bg-muted/40">
                      <span className="font-semibold block text-muted-foreground">Social Hx</span>
                      {clerking.social_history}
                    </div>
                  )}
                </div>

                {clerking.review_of_systems && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Review of Systems</p>
                    <p className="text-xs">{clerking.review_of_systems}</p>
                  </div>
                )}

                {clerking.physical_exam && Object.values(clerking.physical_exam).some(Boolean) && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground mb-1">Physical Examination</p>
                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      {Object.entries(clerking.physical_exam).map(([k, v]) =>
                        v ? (
                          <div key={k} className="p-1.5 rounded bg-muted/40">
                            <span className="uppercase font-semibold text-muted-foreground">{k}: </span>
                            <span>{String(v)}</span>
                          </div>
                        ) : null
                      )}
                    </div>
                  </div>
                )}

                {clerking.investigations_summary && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Initial Investigations</p>
                    <p className="text-xs">{clerking.investigations_summary}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Supporting Photos & Videos */}
          {appointment.patients?.id && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Camera className="h-5 w-5 text-primary" />
                  Clinical Photos, Scans & Videos
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ClinicalMediaPanel
                  patientId={appointment.patients.id}
                  appointmentId={appointmentId}
                  compact
                />
              </CardContent>
            </Card>
          )}

          {/* Visit Lab Requests & Results */}
          {visitLabRequests && visitLabRequests.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FlaskConical className="h-5 w-5 text-primary" />
                  Ordered Lab Tests ({visitLabRequests.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {visitLabRequests.map((req: any) => (
                  <div key={req.id} className="p-2.5 rounded-lg border bg-muted/30 text-sm space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{req.test_name}</span>
                      <Badge variant="outline" className="text-[10px] capitalize">{req.status}</Badge>
                    </div>
                    {req.findings && (
                      <p className="text-xs text-foreground bg-card p-2 rounded border">
                        <strong>Result:</strong> {req.findings}
                        {req.reference_range ? ` (Ref: ${req.reference_range})` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Patient History */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-blue-500" />
                Visit History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {patientHistory && patientHistory.length > 0 ? (
                <div className="space-y-2">
                  {patientHistory.map((visit) => (
                    <div
                      key={visit.id}
                      className="p-3 rounded-lg bg-muted/50 text-sm"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">
                          {format(new Date(visit.appointment_date), "MMM d, yyyy")}
                        </span>
                        <Badge variant="outline" className="text-green-600">Completed</Badge>
                      </div>
                      <p className="mt-1 font-medium">{visit.diagnosis || "No diagnosis recorded"}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-4">
                  No previous visits
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Side - Doctor Input */}
        <div className="space-y-4">
          {/* Consultation Fee */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-green-600" />
                Consultation Fee
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold">{currencySymbol}</span>
                <Input
                  type="number"
                  placeholder="Enter consultation fee"
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                  className="text-lg"
                />
              </div>
            </CardContent>
          </Card>

          {/* Diagnosis */}
          <Card>
            <CardHeader>
              <CardTitle>Diagnosis</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Enter diagnosis..."
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                rows={4}
              />
            </CardContent>
          </Card>

          {/* Order Lab Tests */}
          {settings.modules.lab !== false && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FlaskConical className="h-5 w-5 text-primary" />
                  Order Lab Test
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { name: "Malaria Parasite (MP)", cat: "Parasitology" },
                    { name: "Full Blood Count (FBC)", cat: "Hematology" },
                    { name: "Widal Test", cat: "Serology" },
                    { name: "Urinalysis", cat: "Urinalysis" },
                    { name: "Fasting Blood Sugar", cat: "Biochemistry" },
                  ].map((quick) => (
                    <Button
                      key={quick.name}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={orderLabMutation.isPending || !isOnline}
                      onClick={() => orderLabMutation.mutate({ testName: quick.name, category: quick.cat })}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {quick.name}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-2">
                  <Input
                    value={labTestName}
                    onChange={(e) => setLabTestName(e.target.value)}
                    placeholder="Custom lab test name..."
                    className="h-9 text-sm"
                  />
                  <Select value={labCategory} onValueChange={setLabCategory}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["Hematology", "Serology", "Biochemistry", "Microbiology", "Urinalysis", "Parasitology", "Immunology", "General"].map((c) => (
                        <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9"
                    disabled={!labTestName.trim() || orderLabMutation.isPending || !isOnline}
                    onClick={() => orderLabMutation.mutate(undefined)}
                  >
                    Order
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Prescriptions */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>Prescription</CardTitle>
              {profile?.organization_id && appointmentId && (
                <PrescriptionCamera
                  organizationId={profile.organization_id}
                  appointmentId={appointmentId}
                  onCapture={(url) => setPrescriptionImageUrl(url)}
                />
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Prescription Image Preview */}
              {prescriptionImageUrl && (
                <div className="relative inline-block">
                  <a href={prescriptionImageUrl} target="_blank" rel="noopener noreferrer">
                    <img
                      src={prescriptionImageUrl}
                      alt="Prescription"
                      className="h-20 w-20 object-cover rounded-lg border cursor-pointer hover:opacity-80 transition-opacity"
                    />
                  </a>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute -top-2 -right-2 h-6 w-6 bg-destructive text-destructive-foreground rounded-full"
                    onClick={() => setPrescriptionImageUrl(null)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                  <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                    <Image className="h-3 w-3" />
                    Prescription attached
                  </div>
                </div>
              )}

              {/* Added prescriptions */}
              {prescriptions.length > 0 && (
                <div className="space-y-2">
                  {prescriptions.map((p, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
                    >
                      <div className="flex-1">
                        <p className="font-medium">{p.medicine_name}</p>
                        <p className="text-sm text-muted-foreground">
                          {p.dosage} • {p.frequency} • {p.duration}
                        </p>
                      </div>
                      {p.price && p.price > 0 && (
                        <span className="text-sm font-medium text-green-600 mr-2">
                          {formatCurrency(p.price)}
                        </span>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removePrescription(index)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                  <Separator />
                </div>
              )}

              {/* Add new prescription form */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label>Medicine Name</Label>
                  <Popover open={medicineOpen} onOpenChange={setMedicineOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={medicineOpen}
                        className="w-full justify-between font-normal"
                      >
                        {newPrescription.medicine_name || "Search medicine from inventory..."}
                        <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-full p-0" align="start">
                      <Command>
                        <CommandInput 
                          placeholder="Search medicine..." 
                          value={medicineSearch}
                          onValueChange={setMedicineSearch}
                        />
                        <CommandList>
                          <CommandEmpty>
                            <div className="p-2 text-center">
                              <p className="text-sm text-muted-foreground">No medicine found in inventory</p>
                              <Button 
                                variant="ghost" 
                                size="sm"
                                className="mt-2"
                                onClick={() => {
                                  setNewPrescription({ ...newPrescription, medicine_name: medicineSearch, price: 0 });
                                  setMedicineOpen(false);
                                }}
                              >
                                Use "{medicineSearch}" anyway
                              </Button>
                            </div>
                          </CommandEmpty>
                          <CommandGroup heading="Available Medicines">
                            {filteredMedicines.map((item) => (
                              <CommandItem
                                key={item.id}
                                value={item.item_name}
                                onSelect={() => {
                                  setNewPrescription({ 
                                    ...newPrescription, 
                                    medicine_name: item.item_name,
                                    price: item.price_per_unit || 0
                                  });
                                  setMedicineSearch("");
                                  setMedicineOpen(false);
                                }}
                              >
                                <Pill className="mr-2 h-4 w-4" />
                                <span className="flex-1">{item.item_name}</span>
                                <span className="text-sm text-muted-foreground mr-2">
                                  {formatCurrency(item.price_per_unit)}
                                </span>
                                <Badge variant="secondary">
                                  {item.stock_quantity} in stock
                                </Badge>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                <div>
                  <Label htmlFor="dosage">Dosage</Label>
                  <Input
                    id="dosage"
                    placeholder="e.g., 500mg"
                    value={newPrescription.dosage}
                    onChange={(e) =>
                      setNewPrescription({ ...newPrescription, dosage: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="frequency">Frequency</Label>
                  <Input
                    id="frequency"
                    placeholder="e.g., 3x daily"
                    value={newPrescription.frequency}
                    onChange={(e) =>
                      setNewPrescription({ ...newPrescription, frequency: e.target.value })
                    }
                  />
                </div>
                <div className="col-span-2">
                  <Label htmlFor="duration">Duration</Label>
                  <Input
                    id="duration"
                    placeholder="e.g., 7 days"
                    value={newPrescription.duration}
                    onChange={(e) =>
                      setNewPrescription({ ...newPrescription, duration: e.target.value })
                    }
                  />
                </div>
              </div>
              <Button variant="outline" className="w-full" onClick={addPrescription}>
                <Plus className="h-4 w-4 mr-2" />
                Add Medicine
              </Button>
            </CardContent>
          </Card>

          {/* Doctor Notes */}
          <Card>
            <CardHeader>
              <CardTitle>Private Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Private notes (not visible to patient)..."
                value={doctorNotes}
                onChange={(e) => setDoctorNotes(e.target.value)}
                rows={3}
              />
            </CardContent>
          </Card>

          {/* Bill Summary */}
          <Card className="border-primary">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">Bill Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Consultation Fee</span>
                <span>{formatCurrency(consultationFeeNum)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Medicines ({prescriptions.length} items)</span>
                <span>{formatCurrency(medicineTotal)}</span>
              </div>
              <Separator />
              <div className="flex justify-between font-bold text-lg">
                <span>Total</span>
                <span className="text-primary">{formatCurrency(totalAmount)}</span>
              </div>
            </CardContent>
          </Card>

          {/* Complete Button */}
          <Button
            size="lg"
            className="w-full"
            onClick={() => completeMutation.mutate()}
            disabled={completeMutation.isPending}
          >
            <CheckCircle className="h-5 w-5 mr-2" />
            {completeMutation.isPending ? "Completing..." : "Complete & Generate Invoice"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default Consultation;
