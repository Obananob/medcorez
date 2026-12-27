import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { toast } from "sonner";
import { Plus, CalendarIcon, Check, ChevronsUpDown, Clock, List, CalendarDays, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useOffline } from "@/contexts/OfflineContext";
import { cacheGetTable } from "@/lib/offlineDb";
import { isLikelyNetworkError } from "@/lib/offlineSync";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";

interface AppointmentFormData {
  patient_id: string;
  doctor_id: string;
  date: Date | undefined;
  time: string;
  reason_for_visit: string;
  status: string;
}

const emptyForm: AppointmentFormData = {
  patient_id: "",
  doctor_id: "",
  date: undefined,
  time: "",
  reason_for_visit: "",
  status: "scheduled",
};

const Appointments = () => {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const { isOnline } = useOffline();
  const orgId = profile?.organization_id || null;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<any>(null);
  const [deleteAppointment, setDeleteAppointment] = useState<any>(null);
  const [patientOpen, setPatientOpen] = useState(false);
  const [doctorOpen, setDoctorOpen] = useState(false);
  const [editPatientOpen, setEditPatientOpen] = useState(false);
  const [editDoctorOpen, setEditDoctorOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());
  
  const [formData, setFormData] = useState<AppointmentFormData>({ ...emptyForm });
  const [editFormData, setEditFormData] = useState<AppointmentFormData>({ ...emptyForm });

  const isAdmin = profile?.role === "admin";

  // Fetch appointments (falls back to IndexedDB offline)
  const { data: appointments, isLoading } = useQuery({
    queryKey: ["appointments", orgId],
    queryFn: async () => {
      if (!isOnline && orgId) {
        const cached = await cacheGetTable<any>(orgId, "appointments");
        return cached.sort((a, b) => (b.appointment_date || "").localeCompare(a.appointment_date || ""));
      }
      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(`
            *,
            patients (first_name, last_name),
            doctor:profiles!appointments_doctor_id_fkey (first_name, last_name)
          `)
          .order("appointment_date", { ascending: false });
        if (error) {
          if (orgId && isLikelyNetworkError(error)) {
            return cacheGetTable<any>(orgId, "appointments");
          }
          throw error;
        }
        return data || [];
      } catch (err) {
        if (orgId && isLikelyNetworkError(err)) {
          return cacheGetTable<any>(orgId, "appointments");
        }
        throw err;
      }
    },
  });

  // Fetch patients for dropdown (falls back to IndexedDB offline)
  const { data: patients } = useQuery({
    queryKey: ["patients-dropdown", orgId],
    queryFn: async () => {
      if (!isOnline && orgId) {
        return cacheGetTable<any>(orgId, "patients");
      }
      try {
        const { data, error } = await supabase
          .from("patients")
          .select("id, first_name, last_name, medical_record_number")
          .order("first_name");
        if (error) {
          if (orgId && isLikelyNetworkError(error)) {
            return cacheGetTable<any>(orgId, "patients");
          }
          throw error;
        }
        return data || [];
      } catch (err) {
        if (orgId && isLikelyNetworkError(err)) {
          return cacheGetTable<any>(orgId, "patients");
        }
        throw err;
      }
    },
  });

  // Fetch doctors for dropdown (falls back to IndexedDB offline)
  const { data: doctors } = useQuery({
    queryKey: ["doctors-dropdown", orgId],
    queryFn: async () => {
      if (!isOnline && orgId) {
        const cached = await cacheGetTable<any>(orgId, "staff");
        return cached.filter((s) => s.role === "doctor" && s.user_id);
      }
      try {
        const { data, error } = await supabase
          .from("staff")
          .select("id, first_name, last_name, user_id")
          .eq("role", "doctor")
          .not("user_id", "is", null)
          .order("first_name");
        if (error) {
          if (orgId && isLikelyNetworkError(error)) {
            const cached = await cacheGetTable<any>(orgId, "staff");
            return cached.filter((s) => s.role === "doctor" && s.user_id);
          }
          throw error;
        }
        return data || [];
      } catch (err) {
        if (orgId && isLikelyNetworkError(err)) {
          const cached = await cacheGetTable<any>(orgId, "staff");
          return cached.filter((s) => s.role === "doctor" && s.user_id);
        }
        throw err;
      }
    },
  });

  // Book appointment mutation
  const bookAppointmentMutation = useMutation({
    mutationFn: async (data: AppointmentFormData) => {
      if (!profile?.organization_id) throw new Error("No organization found");
      
      const appointmentDate = new Date(data.date!);
      const [hours, minutes] = data.time.split(":");
      appointmentDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);

      const selectedDoctor = doctors?.find(d => d.id === data.doctor_id);
      const doctorProfileId = selectedDoctor?.user_id || null;
      
      const { error } = await supabase
        .from("appointments")
        .insert({
          patient_id: data.patient_id,
          doctor_id: doctorProfileId,
          appointment_date: appointmentDate.toISOString(),
          reason_for_visit: data.reason_for_visit,
          status: "scheduled",
          organization_id: profile.organization_id,
        });
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming-appointments"] });
      toast.success("Appointment booked successfully");
      setIsDialogOpen(false);
      setFormData({ ...emptyForm });
    },
    onError: (error) => {
      toast.error("Failed to book appointment: " + error.message);
    },
  });

  // Update appointment mutation
  const updateAppointmentMutation = useMutation({
    mutationFn: async ({ id, ...data }: { id: string } & AppointmentFormData) => {
      const appointmentDate = new Date(data.date!);
      const [hours, minutes] = data.time.split(":");
      appointmentDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);

      const selectedDoctor = doctors?.find(d => d.id === data.doctor_id);
      const doctorProfileId = selectedDoctor?.user_id || null;

      const { error } = await supabase
        .from("appointments")
        .update({
          patient_id: data.patient_id,
          doctor_id: doctorProfileId,
          appointment_date: appointmentDate.toISOString(),
          reason_for_visit: data.reason_for_visit,
          status: data.status,
        })
        .eq("id", id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming-appointments"] });
      toast.success("Appointment updated successfully");
      setIsEditDialogOpen(false);
      setEditingAppointment(null);
    },
    onError: (error) => {
      toast.error("Failed to update appointment: " + error.message);
    },
  });

  // Delete appointment mutation
  const deleteAppointmentMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("appointments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-upcoming-appointments"] });
      toast.success("Appointment deleted");
      setDeleteAppointment(null);
    },
    onError: (error) => {
      toast.error("Failed to delete appointment: " + error.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.patient_id || !formData.date || !formData.time) {
      toast.error("Please fill in all required fields");
      return;
    }
    bookAppointmentMutation.mutate(formData);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAppointment || !editFormData.patient_id || !editFormData.date || !editFormData.time) {
      toast.error("Please fill in all required fields");
      return;
    }
    updateAppointmentMutation.mutate({ id: editingAppointment.id, ...editFormData });
  };

  const openEditDialog = (apt: any) => {
    setEditingAppointment(apt);
    const aptDate = new Date(apt.appointment_date);
    // Find the staff record matching this doctor's user_id
    const doctorStaff = doctors?.find(d => d.user_id === apt.doctor_id);
    setEditFormData({
      patient_id: apt.patient_id,
      doctor_id: doctorStaff?.id || "",
      date: aptDate,
      time: format(aptDate, "HH:mm"),
      reason_for_visit: apt.reason_for_visit || "",
      status: apt.status || "scheduled",
    });
    setIsEditDialogOpen(true);
  };

  const getStatusBadgeVariant = (status: string | null) => {
    switch (status) {
      case "scheduled": return "default";
      case "completed": return "secondary";
      case "cancelled": return "destructive";
      case "in-progress": return "outline";
      default: return "secondary";
    }
  };

  const selectedPatient = patients?.find((p) => p.id === formData.patient_id);
  const selectedDoctor = doctors?.find((d) => d.id === formData.doctor_id);
  const editSelectedPatient = patients?.find((p) => p.id === editFormData.patient_id);
  const editSelectedDoctor = doctors?.find((d) => d.id === editFormData.doctor_id);

  // Calendar view data
  const monthStart = startOfMonth(calendarMonth);
  const monthEnd = endOfMonth(calendarMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const getAppointmentsForDay = (date: Date) => {
    return appointments?.filter((apt) =>
      isSameDay(new Date(apt.appointment_date), date)
    ) || [];
  };

  const renderAppointmentForm = (
    data: AppointmentFormData,
    setData: React.Dispatch<React.SetStateAction<AppointmentFormData>>,
    pOpen: boolean,
    setPOpen: (v: boolean) => void,
    dOpen: boolean,
    setDOpen: (v: boolean) => void,
    selPatient: any,
    selDoctor: any,
    isEdit: boolean,
  ) => (
    <>
      {/* Patient Selection */}
      <div className="space-y-2">
        <Label>Patient *</Label>
        <Popover open={pOpen} onOpenChange={setPOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" className="w-full justify-between">
              {selPatient
                ? `${selPatient.first_name} ${selPatient.last_name}`
                : "Select patient..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-full p-0" align="start">
            <Command>
              <CommandInput placeholder="Search patients..." />
              <CommandList>
                <CommandEmpty>No patient found.</CommandEmpty>
                <CommandGroup>
                  {patients?.map((patient) => (
                    <CommandItem
                      key={patient.id}
                      value={`${patient.first_name} ${patient.last_name}`}
                      onSelect={() => {
                        setData((prev) => ({ ...prev, patient_id: patient.id }));
                        setPOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", data.patient_id === patient.id ? "opacity-100" : "opacity-0")} />
                      {patient.first_name} {patient.last_name}
                      <span className="ml-2 text-muted-foreground text-xs">{patient.medical_record_number}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Doctor Selection */}
      <div className="space-y-2">
        <Label>Doctor</Label>
        <Popover open={dOpen} onOpenChange={setDOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" className="w-full justify-between">
              {selDoctor
                ? `Dr. ${selDoctor.first_name} ${selDoctor.last_name}`
                : "Select doctor..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-full p-0" align="start">
            <Command>
              <CommandInput placeholder="Search doctors..." />
              <CommandList>
                <CommandEmpty>No doctor found.</CommandEmpty>
                <CommandGroup>
                  {doctors?.map((doctor) => (
                    <CommandItem
                      key={doctor.id}
                      value={`${doctor.first_name} ${doctor.last_name}`}
                      onSelect={() => {
                        setData((prev) => ({ ...prev, doctor_id: doctor.id }));
                        setDOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", data.doctor_id === doctor.id ? "opacity-100" : "opacity-0")} />
                      Dr. {doctor.first_name} {doctor.last_name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Date & Time */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Date *</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn("w-full justify-start text-left font-normal", !data.date && "text-muted-foreground")}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {data.date ? format(data.date, "PPP") : "Pick a date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={data.date}
                onSelect={(date) => setData((prev) => ({ ...prev, date }))}
                initialFocus
                className="pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-2">
          <Label>Time *</Label>
          <div className="relative">
            <Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="time"
              value={data.time}
              onChange={(e) => setData((prev) => ({ ...prev, time: e.target.value }))}
              className="pl-10"
              required
            />
          </div>
        </div>
      </div>

      {/* Status (edit only) */}
      {isEdit && (
        <div className="space-y-2">
          <Label>Status</Label>
          <Select value={data.status} onValueChange={(v) => setData((prev) => ({ ...prev, status: v }))}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="scheduled">Scheduled</SelectItem>
              <SelectItem value="in-progress">In Progress</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Reason for Visit */}
      <div className="space-y-2">
        <Label>Reason for Visit</Label>
        <Textarea
          value={data.reason_for_visit}
          onChange={(e) => setData((prev) => ({ ...prev, reason_for_visit: e.target.value }))}
          placeholder="Describe the reason for the appointment..."
          rows={3}
        />
      </div>
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Appointments</h1>
          <p className="text-muted-foreground mt-1">Manage patient appointments and scheduling</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Book Appointment
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CalendarIcon className="h-5 w-5" />
                Book New Appointment
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              {renderAppointmentForm(formData, setFormData, patientOpen, setPatientOpen, doctorOpen, setDoctorOpen, selectedPatient, selectedDoctor, false)}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={bookAppointmentMutation.isPending}>
                  {bookAppointmentMutation.isPending ? "Booking..." : "Book Appointment"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Tabs for List/Calendar View */}
      <Tabs defaultValue="list" className="w-full">
        <TabsList>
          <TabsTrigger value="list" className="flex items-center gap-2">
            <List className="h-4 w-4" />
            List View
          </TabsTrigger>
          <TabsTrigger value="calendar" className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4" />
            Calendar View
          </TabsTrigger>
        </TabsList>

        {/* List View */}
        <TabsContent value="list">
          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date/Time</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-40" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                      <TableCell><Skeleton className="h-8 w-8 ml-auto" /></TableCell>
                    </TableRow>
                  ))
                ) : appointments && appointments.length > 0 ? (
                  appointments.map((apt) => (
                    <TableRow key={apt.id}>
                      <TableCell className="font-medium">
                        {format(new Date(apt.appointment_date), "MMM d, yyyy")}
                        <span className="block text-xs text-muted-foreground">
                          {format(new Date(apt.appointment_date), "h:mm a")}
                        </span>
                      </TableCell>
                      <TableCell>
                        {apt.patients?.first_name} {apt.patients?.last_name}
                      </TableCell>
                      <TableCell>
                        {apt.doctor
                          ? `Dr. ${apt.doctor.first_name} ${apt.doctor.last_name}`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-xs truncate">
                        {apt.reason_for_visit || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(apt.status)}>
                          {apt.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEditDialog(apt)}>
                              <Pencil className="h-4 w-4 mr-2" />
                              Edit
                            </DropdownMenuItem>
                            {isAdmin && (
                              <DropdownMenuItem
                                onClick={() => setDeleteAppointment(apt)}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      <p className="text-muted-foreground">No appointments found</p>
                      <Button variant="link" onClick={() => setIsDialogOpen(true)} className="mt-2">
                        Book your first appointment
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Calendar View */}
        <TabsContent value="calendar">
          <div className="border rounded-lg p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">{format(calendarMonth, "MMMM yyyy")}</h3>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1))}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))}>
                  Next
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">{day}</div>
              ))}
              {Array.from({ length: monthStart.getDay() }).map((_, i) => (
                <div key={`empty-${i}`} className="h-24" />
              ))}
              {daysInMonth.map((day) => {
                const dayAppointments = getAppointmentsForDay(day);
                const isToday = isSameDay(day, new Date());
                return (
                  <div
                    key={day.toISOString()}
                    className={cn("h-24 border rounded p-1 overflow-hidden", isToday && "bg-accent/50 border-primary")}
                  >
                    <div className="text-xs font-medium mb-1">{format(day, "d")}</div>
                    <div className="space-y-0.5">
                      {dayAppointments.slice(0, 2).map((apt) => (
                        <div key={apt.id} className="text-xs bg-primary/10 text-primary rounded px-1 truncate">
                          {format(new Date(apt.appointment_date), "h:mm a")} - {apt.patients?.first_name}
                        </div>
                      ))}
                      {dayAppointments.length > 2 && (
                        <div className="text-xs text-muted-foreground">+{dayAppointments.length - 2} more</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5" />
              Edit Appointment
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {renderAppointmentForm(editFormData, setEditFormData, editPatientOpen, setEditPatientOpen, editDoctorOpen, setEditDoctorOpen, editSelectedPatient, editSelectedDoctor, true)}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsEditDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={updateAppointmentMutation.isPending}>
                {updateAppointmentMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteAppointment} onOpenChange={() => setDeleteAppointment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Appointment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this appointment for {deleteAppointment?.patients?.first_name} {deleteAppointment?.patients?.last_name}? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteAppointment && deleteAppointmentMutation.mutate(deleteAppointment.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteAppointmentMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Appointments;
