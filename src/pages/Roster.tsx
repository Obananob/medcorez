import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, differenceInMinutes } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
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
import { CalendarClock, Plus, Clock, Users, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

const SHIFT_LABELS: Record<string, { label: string; color: string }> = {
  morning: { label: "Morning (8am–2pm)", color: "bg-sky-500/10 text-sky-700 border-sky-300" },
  afternoon: { label: "Afternoon (2pm–8pm)", color: "bg-amber-500/10 text-amber-700 border-amber-300" },
  night: { label: "Night (8pm–8am)", color: "bg-indigo-500/10 text-indigo-700 border-indigo-300" },
  on_call: { label: "On Call (24h)", color: "bg-emerald-500/10 text-emerald-700 border-emerald-300" },
};

export default function Roster() {
  const { profile } = useAuth();
  const { hasCapability, isAdmin } = usePermissions();
  const canManage = isAdmin || hasCapability("roster_manage");
  const orgId = profile?.organization_id || null;
  const queryClient = useQueryClient();

  const [selectedDate, setSelectedDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [assignOpen, setAssignOpen] = useState(false);
  const [form, setForm] = useState({
    staff_id: "",
    shift_date: format(new Date(), "yyyy-MM-dd"),
    shift_type: "morning",
    station: "OPD / Triage",
    notes: "",
  });

  const { data: staffList = [] } = useQuery({
    queryKey: ["roster-staff", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data } = await supabase
        .from("staff")
        .select("*")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("first_name");
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: rosters = [], isLoading: loadingRosters } = useQuery({
    queryKey: ["duty-rosters", orgId, selectedDate],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("duty_rosters") as any)
        .select(`*, staff (id, first_name, last_name, role)`)
        .eq("organization_id", orgId)
        .eq("shift_date", selectedDate)
        .order("shift_type");
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const { data: attendance = [] } = useQuery({
    queryKey: ["staff-attendance", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await (supabase.from("staff_attendance") as any)
        .select(`*, staff (first_name, last_name, role)`)
        .eq("organization_id", orgId)
        .order("clock_in_at", { ascending: false })
        .limit(60);
      if (error) return [];
      return data || [];
    },
    enabled: !!orgId,
  });

  const assignMutation = useMutation({
    mutationFn: async () => {
      if (!orgId || !form.staff_id) throw new Error("Select a staff member");
      const { error } = await (supabase.from("duty_rosters") as any).insert({
        organization_id: orgId,
        staff_id: form.staff_id,
        shift_date: form.shift_date,
        shift_type: form.shift_type,
        station: form.station.trim() || null,
        notes: form.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["duty-rosters"] });
      setAssignOpen(false);
      toast.success("Shift added to duty roster");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const deleteRoster = async (id: string) => {
    const { error } = await (supabase.from("duty_rosters") as any).delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["duty-rosters"] });
    toast.success("Shift removed");
  };

  const currentlyOnDuty = attendance.filter((a: any) => !a.clock_out_at);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <CalendarClock className="h-8 w-8 text-primary" />
            Duty Roster & Attendance
          </h1>
          <p className="text-muted-foreground mt-1">
            See who is currently on duty, schedule shifts, and track staff resume times
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setAssignOpen(true)}>
            <Plus className="h-4 w-4 mr-2" /> Assign Shift
          </Button>
        )}
      </div>

      {/* Currently On Duty Live Card */}
      <Card className="border-emerald-500/30 bg-emerald-500/[0.03]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-600" />
            Currently Clocked In ({currentlyOnDuty.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {currentlyOnDuty.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No staff have clocked in right now. Staff can click <strong>Resume Duty</strong> in the top bar when they arrive.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {currentlyOnDuty.map((a: any) => (
                <div
                  key={a.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card text-sm"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-medium">
                    {a.staff ? `${a.staff.first_name} ${a.staff.last_name}` : "Staff"}
                  </span>
                  {a.staff?.role && (
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {a.staff.role.replace("_", " ")}
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    since {format(new Date(a.clock_in_at), "h:mm a")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue="roster" className="space-y-4">
        <TabsList>
          <TabsTrigger value="roster">Daily Duty Roster</TabsTrigger>
          <TabsTrigger value="attendance">Clock-In / Attendance Log ({attendance.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="roster" className="space-y-4">
          <div className="flex items-center gap-3">
            <Label className="text-sm">Shift Date:</Label>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-44"
            />
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff Member</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Shift</TableHead>
                    <TableHead>Station / Ward</TableHead>
                    <TableHead>Notes</TableHead>
                    {canManage && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingRosters ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  ) : rosters.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No shifts scheduled for {format(new Date(selectedDate), "MMM d, yyyy")}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rosters.map((r: any) => {
                      const shift = SHIFT_LABELS[r.shift_type] || { label: r.shift_type, color: "" };
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">
                            {r.staff?.first_name} {r.staff?.last_name}
                          </TableCell>
                          <TableCell className="capitalize text-sm">
                            {r.staff?.role?.replace("_", " ")}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={shift.color}>{shift.label}</Badge>
                          </TableCell>
                          <TableCell>{r.station || "—"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{r.notes || "—"}</TableCell>
                          {canManage && (
                            <TableCell className="text-right">
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => deleteRoster(r.id)}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="attendance">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff Member</TableHead>
                    <TableHead>Resumed (Clock In)</TableHead>
                    <TableHead>Clocked Out</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendance.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        No attendance records yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    attendance.map((a: any) => {
                      const mins = a.clock_out_at
                        ? differenceInMinutes(new Date(a.clock_out_at), new Date(a.clock_in_at))
                        : null;
                      return (
                        <TableRow key={a.id}>
                          <TableCell className="font-medium">
                            {a.staff ? `${a.staff.first_name} ${a.staff.last_name}` : "Staff"}
                            {a.staff?.role && (
                              <span className="block text-xs text-muted-foreground capitalize">
                                {a.staff.role.replace("_", " ")}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-sm">
                            {format(new Date(a.clock_in_at), "MMM d, h:mm a")}
                          </TableCell>
                          <TableCell className="text-sm">
                            {a.clock_out_at ? format(new Date(a.clock_out_at), "MMM d, h:mm a") : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {mins !== null ? `${Math.floor(mins / 60)}h ${mins % 60}m` : "Active"}
                          </TableCell>
                          <TableCell>
                            {a.clock_out_at ? (
                              <Badge variant="secondary">Completed</Badge>
                            ) : (
                              <Badge className="bg-emerald-600">
                                <Clock className="h-3 w-3 mr-1" /> On Duty
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Assign Shift Modal */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Duty Shift</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Staff Member *</Label>
              <Select value={form.staff_id} onValueChange={(v) => setForm({ ...form, staff_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select staff..." /></SelectTrigger>
                <SelectContent>
                  {staffList.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.first_name} {s.last_name} ({s.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={form.shift_date}
                  onChange={(e) => setForm({ ...form, shift_date: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Shift *</Label>
                <Select value={form.shift_type} onValueChange={(v) => setForm({ ...form, shift_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="morning">Morning</SelectItem>
                    <SelectItem value="afternoon">Afternoon</SelectItem>
                    <SelectItem value="night">Night</SelectItem>
                    <SelectItem value="on_call">On Call</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Station / Ward</Label>
              <Input
                value={form.station}
                onChange={(e) => setForm({ ...form, station: e.target.value })}
                placeholder="e.g., Ward A, ICU, OPD, Lab"
              />
            </div>
            <div className="space-y-2">
              <Label>Notes (Optional)</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Covering for..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button onClick={() => assignMutation.mutate()} disabled={assignMutation.isPending}>
              {assignMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
