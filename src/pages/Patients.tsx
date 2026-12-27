import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { cacheGetTable, cacheUpsertRecord } from "@/lib/offlineDb";
import { generateOfflineId, generateTempMRN, isLikelyNetworkError } from "@/lib/offlineSync";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Search, Plus, Eye, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { differenceInYears } from "date-fns";
import { PatientForm, PatientFormData } from "@/components/PatientForm";

interface Patient {
  id: string;
  first_name: string;
  last_name: string;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  emergency_contact: string | null;
  medical_record_number: string | null;
  allergies: string | null;
  avatar_url: string | null;
  organization_id: string;
  created_at: string;
  _offlinePending?: boolean;
}

const Patients = () => {
  const [search, setSearch] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [deletePatient, setDeletePatient] = useState<Patient | null>(null);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  
  const [formData, setFormData] = useState<PatientFormData>({
    first_name: "",
    last_name: "",
    dob: "",
    gender: "",
    phone: "",
    emergency_contact: "",
    allergies: "",
    avatar_url: "",
  });
  
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { isOnline, queueMutation } = useOffline();
  const isAdmin = profile?.role === "admin";
  const orgId = profile?.organization_id || null;

  const handleAddPatientClick = () => {
    resetForm();
    setIsAddDialogOpen(true);
  };

  const filterLocalPatients = (list: Patient[], term: string) => {
    const q = term.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      `${p.first_name} ${p.last_name}`.toLowerCase().includes(q) ||
      (p.phone || "").toLowerCase().includes(q) ||
      (p.medical_record_number || "").toLowerCase().includes(q)
    );
  };

  // Fetch patients (falls back to IndexedDB cache when offline)
  const { data: patients, isLoading } = useQuery({
    queryKey: ["patients", orgId, search],
    queryFn: async () => {
      if (!isOnline && orgId) {
        const cached = await cacheGetTable<Patient>(orgId, "patients");
        cached.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
        return filterLocalPatients(cached, search);
      }

      try {
        let query = supabase
          .from("patients")
          .select("*")
          .order("created_at", { ascending: false });

        if (orgId) {
          query = query.eq("organization_id", orgId);
        }

        if (search) {
          const sanitized = search.replace(/[%_\\().,]/g, "").trim();
          if (sanitized) {
            query = query.or(
              `first_name.ilike.%${sanitized}%,last_name.ilike.%${sanitized}%,phone.ilike.%${sanitized}%,medical_record_number.ilike.%${sanitized}%`
            );
          }
        }

        const { data, error } = await query;
        if (error) {
          if (orgId && isLikelyNetworkError(error)) {
            const cached = await cacheGetTable<Patient>(orgId, "patients");
            return filterLocalPatients(cached, search);
          }
          throw error;
        }
        return data as Patient[];
      } catch (err) {
        if (orgId && isLikelyNetworkError(err)) {
          const cached = await cacheGetTable<Patient>(orgId, "patients");
          return filterLocalPatients(cached, search);
        }
        throw err;
      }
    },
  });

  // Generate sequential MRN using RPC
  const generateMRN = async (): Promise<string> => {
    if (!orgId) {
      throw new Error("Organization ID not found");
    }
    
    const { data, error } = await (supabase.rpc as any)("generate_mrn", {
      org_id: orgId,
    });
    
    if (error) throw error;
    return data as string;
  };

  // Add patient mutation (supports offline queueing with temporary MRN)
  const addPatientMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      if (!orgId) throw new Error("Organization ID not found");

      const basePayload = {
        first_name: data.first_name,
        last_name: data.last_name,
        dob: data.dob || null,
        gender: data.gender || null,
        phone: data.phone || null,
        emergency_contact: data.emergency_contact || null,
        allergies: data.allergies || null,
        avatar_url: data.avatar_url || null,
        organization_id: orgId,
      };

      const queueOffline = async () => {
        const tempId = generateOfflineId();
        const tempMrn = generateTempMRN();
        const createdAt = new Date().toISOString();
        await queueMutation({
          table: "patients",
          operation: "insert",
          record_id: tempId,
          payload: { ...basePayload, medical_record_number: tempMrn },
          optimisticRow: { ...basePayload, id: tempId, medical_record_number: tempMrn, created_at: createdAt },
          label: `New patient: ${data.first_name} ${data.last_name}`,
          meta: { needsMrn: true },
        });
        return { offline: true, tempMrn };
      };

      if (!isOnline) {
        return queueOffline();
      }

      try {
        const mrn = await generateMRN();
        const { data: inserted, error } = await supabase
          .from("patients")
          .insert({ ...basePayload, medical_record_number: mrn })
          .select()
          .single();
        if (error) throw error;
        if (inserted) await cacheUpsertRecord(orgId, "patients", inserted);
        return { offline: false, mrn };
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          return queueOffline();
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-patients-count"] });
      if (res?.offline) {
        toast.info(`Patient saved offline (${res.tempMrn}). Official MRN will be assigned on sync.`);
      } else {
        toast.success("Patient added successfully");
      }
      setIsAddDialogOpen(false);
      resetForm();
    },
    onError: (error) => {
      toast.error("Failed to add patient: " + error.message);
    },
  });

  // Update patient mutation (supports offline queueing)
  const updatePatientMutation = useMutation({
    mutationFn: async ({ id, ...data }: { id: string } & typeof formData) => {
      const updatePayload = {
        first_name: data.first_name,
        last_name: data.last_name,
        dob: data.dob || null,
        gender: data.gender || null,
        phone: data.phone || null,
        emergency_contact: data.emergency_contact || null,
        allergies: data.allergies || null,
        avatar_url: data.avatar_url || null,
      };

      if (!isOnline) {
        await queueMutation({
          table: "patients",
          operation: "update",
          record_id: id,
          payload: updatePayload,
          label: `Update patient: ${data.first_name} ${data.last_name}`,
        });
        return { offline: true };
      }

      try {
        const { data: updated, error } = await supabase
          .from("patients")
          .update(updatePayload)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        if (orgId && updated) await cacheUpsertRecord(orgId, "patients", updated);
        return { offline: false };
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await queueMutation({
            table: "patients",
            operation: "update",
            record_id: id,
            payload: updatePayload,
            label: `Update patient: ${data.first_name} ${data.last_name}`,
          });
          return { offline: true };
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast.success(
        res?.offline ? "Changes saved offline — will sync when connected." : "Patient updated successfully"
      );
      setIsEditDialogOpen(false);
      setEditingPatient(null);
      resetForm();
    },
    onError: (error) => {
      toast.error("Failed to update patient: " + error.message);
    },
  });

  // Delete patient mutation
  const deletePatientMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("patients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-patients-count"] });
      queryClient.invalidateQueries({ queryKey: ["patient-count"] });
      toast.success("Patient deleted");
      setDeletePatient(null);
    },
    onError: (error) => {
      toast.error("Failed to delete patient: " + error.message);
    },
  });

  const resetForm = () => {
    setFormData({
      first_name: "",
      last_name: "",
      dob: "",
      gender: "",
      phone: "",
      emergency_contact: "",
      allergies: "",
      avatar_url: "",
    });
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.first_name || !formData.last_name) {
      toast.error("First name and last name are required");
      return;
    }
    addPatientMutation.mutate(formData);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPatient || !formData.first_name || !formData.last_name) {
      toast.error("First name and last name are required");
      return;
    }
    updatePatientMutation.mutate({ id: editingPatient.id, ...formData });
  };

  const openEditDialog = (patient: Patient) => {
    setEditingPatient(patient);
    setFormData({
      first_name: patient.first_name,
      last_name: patient.last_name,
      dob: patient.dob || "",
      gender: patient.gender || "",
      phone: patient.phone || "",
      emergency_contact: patient.emergency_contact || "",
      allergies: patient.allergies || "",
      avatar_url: patient.avatar_url || "",
    });
    setIsEditDialogOpen(true);
  };

  const calculateAge = (dob: string | null) => {
    if (!dob) return "-";
    return differenceInYears(new Date(), new Date(dob));
  };

  const getInitials = (firstName: string, lastName: string) => {
    return `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase();
  };

  const handleCancel = () => {
    setIsAddDialogOpen(false);
    setIsEditDialogOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Patients</h1>
          <p className="text-muted-foreground mt-1">
            Manage your patient records
            {!isOnline && (
              <Badge variant="outline" className="ml-2 text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                Offline Cache
              </Badge>
            )}
          </p>
        </div>

        <Button onClick={handleAddPatientClick}>
          <Plus className="h-4 w-4 mr-2" />
          Add Patient
        </Button>
      </div>

      {/* Add Patient Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="sm:max-w-[500px]" onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Add New Patient</DialogTitle>
          </DialogHeader>
          <PatientForm
            formData={formData}
            setFormData={setFormData}
            onSubmit={handleAddSubmit}
            onCancel={handleCancel}
            isLoading={addPatientMutation.isPending}
            submitLabel="Save Patient"
          />
        </DialogContent>
      </Dialog>

      {/* Search Bar */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, phone, or MRN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      {/* Patients Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Patients</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <Skeleton className="h-12 flex-1" />
                </div>
              ))}
            </div>
          ) : patients && patients.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>MRN</TableHead>
                  <TableHead>Age</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {patients.map((patient) => (
                  <TableRow
                    key={patient.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => navigate(`/patients/${patient.id}`)}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar>
                          <AvatarImage src={patient.avatar_url || undefined} />
                          <AvatarFallback className="bg-primary/10 text-primary">
                            {getInitials(patient.first_name, patient.last_name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">
                          {patient.first_name} {patient.last_name}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      <span>{patient.medical_record_number || "-"}</span>
                      {patient._offlinePending && (
                        <Badge variant="outline" className="ml-2 text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                          Pending Sync
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{calculateAge(patient.dob)}</TableCell>
                    <TableCell>{patient.phone || "-"}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => navigate(`/patients/${patient.id}`)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {isAdmin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEditDialog(patient)}>
                                <Pencil className="h-4 w-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => setDeletePatient(patient)}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-12">
              <p className="text-muted-foreground mb-4">No patients found</p>
              <Button onClick={() => setIsAddDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Add Your First Patient
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px]" onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Edit Patient</DialogTitle>
          </DialogHeader>
          <PatientForm
            formData={formData}
            setFormData={setFormData}
            onSubmit={handleEditSubmit}
            onCancel={handleCancel}
            isLoading={updatePatientMutation.isPending}
            submitLabel="Save Changes"
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deletePatient} onOpenChange={() => setDeletePatient(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Patient</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete {deletePatient?.first_name} {deletePatient?.last_name}?
              This will also delete all their appointments and medical records. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletePatient && deletePatientMutation.mutate(deletePatient.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletePatientMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Patients;