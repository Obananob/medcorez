import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  BedDouble,
  Plus,
  CheckCircle2,
  UserCheck,
  Wrench,
  Activity,
  Loader2,
  LogOut as DischargeIcon,
} from "lucide-react";
import { toast } from "sonner";

export default function WardsAndBeds() {
  const { profile, user } = useAuth();
  const orgId = profile?.organization_id || null;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [addWardOpen, setAddWardOpen] = useState(false);
  const [addBedOpen, setAddBedOpen] = useState(false);
  const [admitOpen, setAdmitOpen] = useState(false);
  const [selectedAdmission, setSelectedAdmission] = useState<any>(null);
  const [dischargeNotes, setDischargeNotes] = useState("");

  const [wardForm, setWardForm] = useState({ name: "", ward_type: "general", floor_or_wing: "" });
  const [bedForm, setBedForm] = useState({ ward_id: "", bed_number: "", bed_category: "GENERAL" });
  const [admitForm, setAdmitForm] = useState({
    patient_id: "",
    bed_id: "",
    attending_doctor_id: "",
    admission_reason: "",
  });

  // Fetch wards + beds + active admissions
  const { data: wards = [], isLoading: loadingWards } = useQuery({
    queryKey: ["wards", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("wards") as any)
        .select("*")
        .eq("organization_id", orgId)
        .order("name");
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: beds = [], isLoading: loadingBeds } = useQuery({
    queryKey: ["beds", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("beds") as any)
        .select("*")
        .eq("organization_id", orgId)
        .order("bed_number");
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: admissions = [] } = useQuery({
    queryKey: ["admissions", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("admissions") as any)
        .select(`
          *,
          patients (id, first_name, last_name, medical_record_number, gender),
          beds (id, bed_number, ward_id, wards (name))
        `)
        .eq("organization_id", orgId)
        .order("admitted_at", { ascending: false });
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ["wards-patients", orgId],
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

  const { data: doctors = [] } = useQuery({
    queryKey: ["wards-doctors", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data } = await supabase
        .from("staff")
        .select("user_id, first_name, last_name")
        .eq("organization_id", orgId)
        .eq("role", "doctor")
        .not("user_id", "is", null);
      return data || [];
    },
    enabled: !!orgId,
  });

  const addWardMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !wardForm.name.trim()) throw new Error("Ward name is required");
      const { error } = await (supabase.from("wards") as any).insert({
        organization_id: orgId,
        name: wardForm.name.trim(),
        ward_type: wardForm.ward_type,
        floor_or_wing: wardForm.floor_or_wing.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wards"] });
      setAddWardOpen(false);
      setWardForm({ name: "", ward_type: "general", floor_or_wing: "" });
      toast.success("Ward created");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const addBedMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !bedForm.ward_id || !bedForm.bed_number.trim()) {
        throw new Error("Ward and bed number are required");
      }
      const { error } = await (supabase.from("beds") as any).insert({
        organization_id: orgId,
        ward_id: bedForm.ward_id,
        bed_number: bedForm.bed_number.trim().toUpperCase(),
        bed_category: bedForm.bed_category,
        status: "available",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["beds"] });
      setAddBedOpen(false);
      setBedForm({ ward_id: "", bed_number: "", bed_category: "GENERAL" });
      toast.success("Bed added");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const admitMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !admitForm.patient_id || !admitForm.bed_id) {
        throw new Error("Select both a patient and an available bed");
      }
      const { error: admErr } = await (supabase.from("admissions") as any).insert({
        organization_id: orgId,
        patient_id: admitForm.patient_id,
        bed_id: admitForm.bed_id,
        admitted_by: user?.id || null,
        attending_doctor_id: admitForm.attending_doctor_id || null,
        admission_reason: admitForm.admission_reason.trim() || null,
        status: "admitted",
      });
      if (admErr) throw admErr;

      const { error: bedErr } = await (supabase.from("beds") as any)
        .update({ status: "occupied" })
        .eq("id", admitForm.bed_id);
      if (bedErr) throw bedErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admissions"] });
      queryClient.invalidateQueries({ queryKey: ["beds"] });
      setAdmitOpen(false);
      setAdmitForm({ patient_id: "", bed_id: "", attending_doctor_id: "", admission_reason: "" });
      toast.success("Patient admitted to bed");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const dischargeMutation = useMutation({
    mutationFn: async (admission: any) => {
      const { error: admErr } = await (supabase.from("admissions") as any)
        .update({
          status: "discharged",
          discharged_at: new Date().toISOString(),
          discharge_notes: dischargeNotes.trim() || null,
        })
        .eq("id", admission.id);
      if (admErr) throw admErr;

      if (admission.bed_id) {
        await (supabase.from("beds") as any)
          .update({ status: "available" })
          .eq("id", admission.bed_id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admissions"] });
      queryClient.invalidateQueries({ queryKey: ["beds"] });
      setSelectedAdmission(null);
      setDischargeNotes("");
      toast.success("Patient discharged & bed marked available");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const toggleMaintenance = async (bed: any) => {
    const nextStatus = bed.status === "maintenance" ? "available" : "maintenance";
    const { error } = await (supabase.from("beds") as any)
      .update({ status: nextStatus })
      .eq("id", bed.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["beds"] });
    toast.success(`Bed ${bed.bed_number} marked ${nextStatus}`);
  };

  const activeAdmissions = admissions.filter((a: any) => a.status === "admitted");
  const availableBeds = beds.filter((b: any) => b.status === "available");
  const occupiedBeds = beds.filter((b: any) => b.status === "occupied");
  const maintenanceBeds = beds.filter((b: any) => b.status === "maintenance");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <BedDouble className="h-8 w-8 text-primary" />
            Admissions & Beds
          </h1>
          <p className="text-muted-foreground mt-1">
            Live ward availability, bed allocation, and inpatient admissions
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setAddWardOpen(true)}>
            <Plus className="h-4 w-4 mr-1" /> Add Ward
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddBedOpen(true)} disabled={wards.length === 0}>
            <Plus className="h-4 w-4 mr-1" /> Add Bed
          </Button>
          <Button size="sm" onClick={() => setAdmitOpen(true)} disabled={availableBeds.length === 0}>
            <Plus className="h-4 w-4 mr-1" /> Admit Patient
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-slate-900 text-white border-0">
          <CardContent className="p-4">
            <p className="text-xs text-slate-300">Total Beds</p>
            <p className="text-3xl font-bold mt-1">{beds.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-emerald-600 text-white border-0">
          <CardContent className="p-4">
            <p className="text-xs text-emerald-100 flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" /> Available
            </p>
            <p className="text-3xl font-bold mt-1">{availableBeds.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-rose-600 text-white border-0">
          <CardContent className="p-4">
            <p className="text-xs text-rose-100 flex items-center gap-1">
              <UserCheck className="h-3.5 w-3.5" /> Occupied
            </p>
            <p className="text-3xl font-bold mt-1">{occupiedBeds.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-amber-500 text-white border-0">
          <CardContent className="p-4">
            <p className="text-xs text-amber-100 flex items-center gap-1">
              <Wrench className="h-3.5 w-3.5" /> Maintenance
            </p>
            <p className="text-3xl font-bold mt-1">{maintenanceBeds.length}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="grid" className="space-y-4">
        <TabsList>
          <TabsTrigger value="grid">Bed Grid</TabsTrigger>
          <TabsTrigger value="admissions">Active Admissions ({activeAdmissions.length})</TabsTrigger>
        </TabsList>

        {/* Bed Grid grouped by Ward */}
        <TabsContent value="grid" className="space-y-6">
          {loadingWards || loadingBeds ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : wards.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <BedDouble className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                <p className="text-sm text-muted-foreground">No wards configured yet. Create your first ward (e.g., Ward A, ICU, Maternity) to start managing beds.</p>
                <Button onClick={() => setAddWardOpen(true)}>
                  <Plus className="h-4 w-4 mr-1" /> Create First Ward
                </Button>
              </CardContent>
            </Card>
          ) : (
            wards.map((ward: any) => {
              const wardBeds = beds.filter((b: any) => b.ward_id === ward.id);
              const freeCount = wardBeds.filter((b: any) => b.status === "available").length;

              return (
                <Card key={ward.id}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base font-semibold flex items-center gap-2">
                          {ward.name}
                          <Badge variant="outline" className="text-[10px] capitalize">{ward.ward_type}</Badge>
                        </CardTitle>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {freeCount} free / {wardBeds.length} total
                          {ward.floor_or_wing ? ` • ${ward.floor_or_wing}` : ""}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs"
                        onClick={() => {
                          setBedForm({ ...bedForm, ward_id: ward.id });
                          setAddBedOpen(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add Bed
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {wardBeds.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No beds in this ward yet.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                        {wardBeds.map((bed: any) => {
                          const occupant = activeAdmissions.find((a: any) => a.bed_id === bed.id);
                          const cardStyle =
                            bed.status === "available"
                              ? "border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/20 hover:border-emerald-500"
                              : bed.status === "occupied"
                              ? "border-rose-300 bg-rose-50/70 dark:bg-rose-950/20 hover:border-rose-500"
                              : "border-amber-300 bg-amber-50/70 dark:bg-amber-950/20";

                          return (
                            <div
                              key={bed.id}
                              onClick={() => {
                                if (bed.status === "available") {
                                  setAdmitForm({ ...admitForm, bed_id: bed.id });
                                  setAdmitOpen(true);
                                } else if (occupant) {
                                  setSelectedAdmission(occupant);
                                } else {
                                  toggleMaintenance(bed);
                                }
                              }}
                              className={`rounded-xl border-2 p-3 cursor-pointer transition-all space-y-1.5 ${cardStyle}`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-sm">{bed.bed_number}</span>
                                <BedDouble
                                  className={`h-4 w-4 ${
                                    bed.status === "available"
                                      ? "text-emerald-600"
                                      : bed.status === "occupied"
                                      ? "text-rose-600"
                                      : "text-amber-600"
                                  }`}
                                />
                              </div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                {bed.bed_category}
                              </p>
                              {occupant ? (
                                <p className="text-xs font-medium text-rose-700 dark:text-rose-300 truncate">
                                  {occupant.patients?.first_name} {occupant.patients?.last_name}
                                </p>
                              ) : (
                                <p className="text-[11px] capitalize text-muted-foreground">
                                  {bed.status === "available" ? "Click to admit" : "Maintenance"}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        {/* Active Admissions Table */}
        <TabsContent value="admissions">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient</TableHead>
                    <TableHead>Ward / Bed</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Admitted</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeAdmissions.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        No patients currently admitted.
                      </TableCell>
                    </TableRow>
                  ) : (
                    activeAdmissions.map((adm: any) => (
                      <TableRow key={adm.id}>
                        <TableCell className="font-medium">
                          {adm.patients?.first_name} {adm.patients?.last_name}
                          <span className="block text-xs text-muted-foreground font-mono">
                            {adm.patients?.medical_record_number || "No MRN"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {adm.beds?.wards?.name || "Ward"} • {adm.beds?.bed_number || "—"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">{adm.admission_reason || "—"}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {format(new Date(adm.admitted_at), "MMM d, h:mm a")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/monitoring?patientId=${adm.patient_id}`)}
                            >
                              <Activity className="h-3.5 w-3.5 mr-1" /> Monitor
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => setSelectedAdmission(adm)}
                            >
                              <DischargeIcon className="h-3.5 w-3.5 mr-1" /> Discharge
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Ward Modal */}
      <Dialog open={addWardOpen} onOpenChange={setAddWardOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Ward</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Ward Name *</Label>
              <Input
                value={wardForm.name}
                onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })}
                placeholder="e.g., Ward A, ICU, Maternity Ward"
              />
            </div>
            <div className="space-y-2">
              <Label>Ward Type</Label>
              <Select
                value={wardForm.ward_type}
                onValueChange={(v) => setWardForm({ ...wardForm, ward_type: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">General Ward</SelectItem>
                  <SelectItem value="icu">ICU</SelectItem>
                  <SelectItem value="maternity">Maternity</SelectItem>
                  <SelectItem value="pediatric">Pediatric</SelectItem>
                  <SelectItem value="emergency">Emergency / Observation</SelectItem>
                  <SelectItem value="private">Private Suite</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Floor / Wing (Optional)</Label>
              <Input
                value={wardForm.floor_or_wing}
                onChange={(e) => setWardForm({ ...wardForm, floor_or_wing: e.target.value })}
                placeholder="e.g., Ground Floor, East Wing"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddWardOpen(false)}>Cancel</Button>
            <Button onClick={() => addWardMutation.mutate()} disabled={addWardMutation.isPending}>
              {addWardMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Ward
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Bed Modal */}
      <Dialog open={addBedOpen} onOpenChange={setAddBedOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Bed to Ward</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Ward *</Label>
              <Select value={bedForm.ward_id} onValueChange={(v) => setBedForm({ ...bedForm, ward_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select ward..." /></SelectTrigger>
                <SelectContent>
                  {wards.map((w: any) => (
                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Bed Number / Label *</Label>
              <Input
                value={bedForm.bed_number}
                onChange={(e) => setBedForm({ ...bedForm, bed_number: e.target.value })}
                placeholder="e.g., A-01, ICU-02"
              />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select
                value={bedForm.bed_category}
                onValueChange={(v) => setBedForm({ ...bedForm, bed_category: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="GENERAL">GENERAL</SelectItem>
                  <SelectItem value="ICU">ICU</SelectItem>
                  <SelectItem value="MATERNITY">MATERNITY</SelectItem>
                  <SelectItem value="PEDIATRIC">PEDIATRIC</SelectItem>
                  <SelectItem value="PRIVATE">PRIVATE</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddBedOpen(false)}>Cancel</Button>
            <Button onClick={() => addBedMutation.mutate()} disabled={addBedMutation.isPending}>
              {addBedMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Add Bed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admit Patient Modal */}
      <Dialog open={admitOpen} onOpenChange={setAdmitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Admit Patient to Bed</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <Select
                value={admitForm.patient_id}
                onValueChange={(v) => setAdmitForm({ ...admitForm, patient_id: v })}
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
              <Label>Available Bed *</Label>
              <Select
                value={admitForm.bed_id}
                onValueChange={(v) => setAdmitForm({ ...admitForm, bed_id: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select available bed..." /></SelectTrigger>
                <SelectContent>
                  {availableBeds.map((b: any) => {
                    const w = wards.find((wd: any) => wd.id === b.ward_id);
                    return (
                      <SelectItem key={b.id} value={b.id}>
                        {w?.name || "Ward"} — {b.bed_number} ({b.bed_category})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Attending Doctor (Optional)</Label>
              <Select
                value={admitForm.attending_doctor_id}
                onValueChange={(v) => setAdmitForm({ ...admitForm, attending_doctor_id: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select doctor..." /></SelectTrigger>
                <SelectContent>
                  {doctors.map((d: any) => (
                    <SelectItem key={d.user_id} value={d.user_id}>
                      Dr. {d.first_name} {d.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Admission Reason / Diagnosis</Label>
              <Textarea
                value={admitForm.admission_reason}
                onChange={(e) => setAdmitForm({ ...admitForm, admission_reason: e.target.value })}
                placeholder="e.g., Severe Malaria, Post-op observation..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdmitOpen(false)}>Cancel</Button>
            <Button onClick={() => admitMutation.mutate()} disabled={admitMutation.isPending}>
              {admitMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirm Admission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discharge / Occupied Bed Modal */}
      <Dialog open={!!selectedAdmission} onOpenChange={(o) => !o && setSelectedAdmission(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedAdmission?.patients?.first_name} {selectedAdmission?.patients?.last_name}
            </DialogTitle>
          </DialogHeader>
          {selectedAdmission && (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted/40 border text-sm space-y-1">
                <p><strong>Bed:</strong> {selectedAdmission.beds?.wards?.name} — {selectedAdmission.beds?.bed_number}</p>
                <p><strong>Admitted:</strong> {format(new Date(selectedAdmission.admitted_at), "MMM d, yyyy h:mm a")}</p>
                {selectedAdmission.admission_reason && (
                  <p><strong>Reason:</strong> {selectedAdmission.admission_reason}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Discharge Notes (Optional)</Label>
                <Textarea
                  value={dischargeNotes}
                  onChange={(e) => setDischargeNotes(e.target.value)}
                  placeholder="Condition on discharge, follow-up plan..."
                  rows={2}
                />
              </div>
              <div className="flex flex-wrap gap-2 justify-end">
                <Button
                  variant="outline"
                  onClick={() => {
                    const pid = selectedAdmission.patient_id;
                    setSelectedAdmission(null);
                    navigate(`/monitoring?patientId=${pid}`);
                  }}
                >
                  <Activity className="h-4 w-4 mr-1" /> Open Monitoring Chart
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => dischargeMutation.mutate(selectedAdmission)}
                  disabled={dischargeMutation.isPending}
                >
                  {dischargeMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Discharge Patient
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
