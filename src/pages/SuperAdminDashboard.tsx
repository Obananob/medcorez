import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Hospital,
  Activity,
  Clock,
  Users,
  User,
  Search,
  RefreshCw,
  MoreVertical,
  ShieldAlert,
  Trash2,
  TrendingUp,
  MoreHorizontal,
  Loader2,
  AlertTriangle,
  Eye,
  Mail,
  Phone,
  MapPin,
  Calendar,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Table as ShadcnTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { format, formatDistanceToNow } from "date-fns";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface SuperAdminStats {
  total_hospitals: number;
  active_hospitals: number;
  restricted_hospitals: number;
  total_staff: number;
  total_patients: number;
}

interface HospitalRecord {
  id: string;
  name: string;
  slug: string;
  hospital_type: string;
  plan: string;
  status: string;
  created_at: string;
  staff_count: number;
  patient_count: number;
}

interface HospitalDetail extends HospitalRecord {
  address: string | null;
  phone: string | null;
  support_email: string | null;
  currency_symbol: string | null;
  timezone: string | null;
  primary_color: string | null;
  logo_url: string | null;
  active_staff_count: number;
  appointment_count: number;
  last_appointment_at: string | null;
  paid_revenue: number;
  unpaid_amount: number;
  error_count_7d: number;
}

interface AppLogRecord {
  id: string;
  created_at: string;
  log_type: string;
  message: string;
  metadata: Record<string, unknown> | null;
  organization_id: string | null;
  organization_name: string | null;
  user_id: string | null;
}

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState<SuperAdminStats | null>(null);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [filteredHospitals, setFilteredHospitals] = useState<HospitalRecord[]>([]);
  const [logs, setLogs] = useState<AppLogRecord[]>([]);
  const [logsSupported, setLogsSupported] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [logFilter, setLogFilter] = useState<"all" | "js_error" | "api_error" | "auth_error">("all");
  const { toast } = useToast();
  const [hospitalToDelete, setHospitalToDelete] = useState<HospitalRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [detailHospital, setDetailHospital] = useState<HospitalDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const refreshData = async () => {
    setIsLoading(true);
    try {
      const { data: statsData, error: statsError } = await (supabase.rpc as any)("get_super_admin_stats");
      if (statsError) throw statsError;
      setStats(statsData as SuperAdminStats);

      const { data: hospData, error: hospError } = await (supabase.rpc as any)("get_super_admin_hospitals");
      if (hospError) throw hospError;
      setHospitals(hospData as HospitalRecord[]);
      setFilteredHospitals(hospData as HospitalRecord[]);

      // Fetch system logs (graceful fallback if migration not yet applied)
      const { data: logsData, error: logsError } = await (supabase.rpc as any)("get_super_admin_logs", {
        limit_count: 100,
      });
      if (logsError) {
        setLogsSupported(false);
      } else {
        setLogsSupported(true);
        setLogs((logsData || []) as AppLogRecord[]);
      }
    } catch (error: unknown) {
      console.error("Error refreshing data:", error);
      toast({
        title: "Failed to load platform data",
        description: error instanceof Error ? error.message : "Could not fetch Super Admin metrics.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredHospitals(hospitals);
      return;
    }
    const q = searchQuery.toLowerCase();
    setFilteredHospitals(
      hospitals.filter((h) => h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q))
    );
  }, [searchQuery, hospitals]);

  const openHospitalDetail = async (hospital: HospitalRecord) => {
    setDetailOpen(true);
    setLoadingDetail(true);
    setDetailHospital(null);
    try {
      const { data, error } = await (supabase.rpc as any)("get_super_admin_hospital_detail", {
        target_org_id: hospital.id,
      });
      if (error) throw error;
      setDetailHospital(data as HospitalDetail);
    } catch {
      // Fallback to basic row data if detail RPC migration isn't applied yet
      setDetailHospital({
        ...hospital,
        address: null,
        phone: null,
        support_email: null,
        currency_symbol: null,
        timezone: null,
        primary_color: null,
        logo_url: null,
        active_staff_count: hospital.staff_count,
        appointment_count: 0,
        last_appointment_at: null,
        paid_revenue: 0,
        unpaid_amount: 0,
        error_count_7d: 0,
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUpdateStatus = async (hospitalId: string, newStatus: string) => {
    try {
      const { error } = await (supabase.rpc as any)("update_hospital_status", {
        target_org_id: hospitalId,
        new_status: newStatus,
      });
      if (error) throw error;
      toast({ title: "Status Updated", description: `Hospital is now ${newStatus}.` });
      if (detailHospital?.id === hospitalId) {
        setDetailHospital({ ...detailHospital, status: newStatus });
      }
      refreshData();
    } catch (error: unknown) {
      toast({
        title: "Update Failed",
        description: error instanceof Error ? error.message : "Could not update.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteHospital = async () => {
    if (!hospitalToDelete) return;
    setIsDeleting(true);
    try {
      const { error } = await (supabase.rpc as any)("delete_hospital", {
        target_org_id: hospitalToDelete.id,
      });
      if (error) throw error;
      toast({
        title: "Hospital Deleted",
        description: `${hospitalToDelete.name} has been permanently removed.`,
      });
      setHospitalToDelete(null);
      refreshData();
    } catch (error: unknown) {
      toast({
        title: "Deletion Failed",
        description: error instanceof Error ? error.message : "Failed.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge variant="outline" className="text-[10px] text-success border-success/30 bg-success/10">Active</Badge>;
      case "paused":
        return <Badge variant="outline" className="text-[10px] text-warning border-warning/30 bg-warning/10">Paused</Badge>;
      case "restricted":
        return <Badge variant="destructive" className="text-[10px]">Restricted</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px]">{status}</Badge>;
    }
  };

  const filteredLogs = logFilter === "all" ? logs : logs.filter((l) => l.log_type === logFilter);

  const statCards = [
    { title: "Total Hospitals", value: stats?.total_hospitals, icon: Hospital, color: "text-primary", bgColor: "bg-primary/10", subtitle: "Registered facilities" },
    { title: "Active", value: stats?.active_hospitals, icon: Activity, color: "text-success", bgColor: "bg-success/10", subtitle: "Currently operating" },
    { title: "Restricted", value: stats?.restricted_hospitals, icon: ShieldAlert, color: "text-destructive", bgColor: "bg-destructive/10", subtitle: "Paused or suspended" },
    { title: "Total Staff", value: stats?.total_staff, icon: Users, color: "text-primary", bgColor: "bg-primary/10", subtitle: "Across all orgs" },
    { title: "Total Patients", value: stats?.total_patients, icon: User, color: "text-success", bgColor: "bg-success/10", subtitle: "Platform-wide" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Platform Overview</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Global metrics, hospital directory, and live system error monitoring.
          </p>
        </div>
        <Button variant="outline" size="sm" className="h-8 text-xs" onClick={refreshData} disabled={isLoading}>
          <RefreshCw className={`mr-2 h-3 w-3 ${isLoading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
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
              <div className="flex items-end justify-between">
                <span className="text-2xl font-bold text-foreground">
                  {isLoading ? "-" : stat.value?.toLocaleString() || "0"}
                </span>
                <Badge variant="outline" className="text-[10px] text-success border-success/30 bg-success/10">
                  <TrendingUp className="h-3 w-3 mr-0.5" /> Live
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{stat.subtitle}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="hospitals" className="space-y-4">
        <TabsList>
          <TabsTrigger value="hospitals" className="gap-1.5">
            <Hospital className="h-4 w-4" />
            Hospitals ({hospitals.length})
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            System Logs
            {logs.length > 0 && (
              <Badge variant="secondary" className="ml-1 text-[10px] h-4 px-1.5">
                {logs.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* Hospitals Directory Tab */}
        <TabsContent value="hospitals">
          <Card className="border-border/50">
            <CardHeader className="pb-3">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                <CardTitle className="text-sm font-semibold">Organizations Directory</CardTitle>
                <div className="relative w-full md:w-72">
                  <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name or slug..."
                    className="pl-8 h-8 text-sm"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="rounded-xl border overflow-hidden">
                <ShadcnTable>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="text-xs">Hospital</TableHead>
                      <TableHead className="text-xs">Portal URL</TableHead>
                      <TableHead className="text-xs">Type</TableHead>
                      <TableHead className="text-xs text-center">Staff</TableHead>
                      <TableHead className="text-xs text-center">Patients</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                      <TableHead className="text-xs">Registered</TableHead>
                      <TableHead className="text-xs text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      <TableRow>
                        <TableCell colSpan={8} className="h-24 text-center">
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : filteredHospitals.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="h-24 text-center text-sm text-muted-foreground">
                          No hospitals found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredHospitals.map((hospital) => (
                        <TableRow
                          key={hospital.id}
                          className="hover:bg-muted/30 cursor-pointer"
                          onClick={() => openHospitalDetail(hospital)}
                        >
                          <TableCell className="font-medium text-sm">{hospital.name}</TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <a
                              href={`/h/${hospital.slug}/login`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-mono bg-muted px-2 py-1 rounded-md text-primary hover:underline"
                            >
                              /h/{hospital.slug}
                            </a>
                          </TableCell>
                          <TableCell className="capitalize text-sm">{hospital.hospital_type}</TableCell>
                          <TableCell className="text-center text-sm">{hospital.staff_count}</TableCell>
                          <TableCell className="text-center text-sm">{hospital.patient_count}</TableCell>
                          <TableCell>{getStatusBadge(hospital.status)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {format(new Date(hospital.created_at), "MMM d, yyyy")}
                          </TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" className="h-7 w-7 p-0">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => openHospitalDetail(hospital)} className="text-xs">
                                  <Eye className="mr-2 h-3 w-3" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel className="text-xs">Manage Status</DropdownMenuLabel>
                                {hospital.status !== "active" && (
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "active")} className="text-xs">
                                    <Activity className="mr-2 h-3 w-3 text-success" /> Set Active
                                  </DropdownMenuItem>
                                )}
                                {hospital.status !== "paused" && (
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "paused")} className="text-xs">
                                    <Clock className="mr-2 h-3 w-3 text-warning" /> Pause
                                  </DropdownMenuItem>
                                )}
                                {hospital.status !== "restricted" && (
                                  <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "restricted")} className="text-xs">
                                    <ShieldAlert className="mr-2 h-3 w-3 text-destructive" /> Restrict
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive focus:bg-destructive focus:text-destructive-foreground text-xs"
                                  onClick={() => setHospitalToDelete(hospital)}
                                >
                                  <Trash2 className="mr-2 h-3 w-3" /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </ShadcnTable>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* System Logs Tab */}
        <TabsContent value="logs">
          <Card className="border-border/50">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <CardTitle className="text-sm font-semibold">Application Error & Telemetry Logs</CardTitle>
                <div className="flex gap-1 bg-muted p-1 rounded-lg">
                  {(["all", "js_error", "api_error", "auth_error"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLogFilter(t)}
                      className={`text-xs px-2.5 py-1 rounded-md transition-colors ${
                        logFilter === t
                          ? "bg-card text-foreground shadow-sm font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t === "all" ? "All" : t.replace("_", " ").toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {!logsSupported ? (
                <div className="text-center py-10 text-sm text-muted-foreground">
                  Run migration <code className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">20261227100000_super_admin_logs_and_details.sql</code> in Supabase to view cross-facility logs here.
                </div>
              ) : filteredLogs.length === 0 ? (
                <div className="text-center py-10 text-sm text-muted-foreground">
                  No errors logged — all systems healthy.
                </div>
              ) : (
                <div className="rounded-xl border overflow-hidden">
                  <ShadcnTable>
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="text-xs">Time</TableHead>
                        <TableHead className="text-xs">Type</TableHead>
                        <TableHead className="text-xs">Facility</TableHead>
                        <TableHead className="text-xs">Message</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {log.log_type}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {log.organization_name || "Platform / Unauthenticated"}
                          </TableCell>
                          <TableCell className="text-xs text-foreground max-w-md truncate" title={log.message}>
                            {log.message}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </ShadcnTable>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Hospital Detail Modal */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Hospital className="h-5 w-5 text-primary" />
              {detailHospital?.name || "Hospital Details"}
            </DialogTitle>
            <DialogDescription>
              Facility profile, live usage metrics, and quick status controls.
            </DialogDescription>
          </DialogHeader>

          {loadingDetail ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : detailHospital ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border">
                <div>
                  <p className="text-xs text-muted-foreground">Portal Slug</p>
                  <p className="font-mono text-xs">/h/{detailHospital.slug}/login</p>
                </div>
                {getStatusBadge(detailHospital.status)}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-2.5 rounded-lg border bg-card">
                  <p className="text-[11px] text-muted-foreground">Active Staff</p>
                  <p className="text-lg font-bold">{detailHospital.active_staff_count}/{detailHospital.staff_count}</p>
                </div>
                <div className="p-2.5 rounded-lg border bg-card">
                  <p className="text-[11px] text-muted-foreground">Patients</p>
                  <p className="text-lg font-bold">{detailHospital.patient_count}</p>
                </div>
                <div className="p-2.5 rounded-lg border bg-card">
                  <p className="text-[11px] text-muted-foreground">Visits</p>
                  <p className="text-lg font-bold">{detailHospital.appointment_count}</p>
                </div>
                <div className="p-2.5 rounded-lg border bg-card">
                  <p className="text-[11px] text-muted-foreground">Errors (7d)</p>
                  <p className={`text-lg font-bold ${detailHospital.error_count_7d > 0 ? "text-destructive" : ""}`}>
                    {detailHospital.error_count_7d}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs p-3 rounded-lg border bg-muted/20">
                {detailHospital.address && (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> {detailHospital.address}
                  </p>
                )}
                {detailHospital.phone && (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5 shrink-0" /> {detailHospital.phone}
                  </p>
                )}
                {detailHospital.support_email && (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Mail className="h-3.5 w-3.5 shrink-0" /> {detailHospital.support_email}
                  </p>
                )}
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  Last visit:{" "}
                  {detailHospital.last_appointment_at
                    ? formatDistanceToNow(new Date(detailHospital.last_appointment_at), { addSuffix: true })
                    : "No visits recorded yet"}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {detailHospital.status !== "active" && (
                  <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(detailHospital.id, "active")}>
                    Set Active
                  </Button>
                )}
                {detailHospital.status !== "paused" && (
                  <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(detailHospital.id, "paused")}>
                    Pause Facility
                  </Button>
                )}
                {detailHospital.status !== "restricted" && (
                  <Button size="sm" variant="destructive" onClick={() => handleUpdateStatus(detailHospital.id, "restricted")}>
                    Restrict
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <AlertDialog open={!!hospitalToDelete} onOpenChange={(open) => !open && setHospitalToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{hospitalToDelete?.name}</strong> and all associated data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={handleDeleteHospital} disabled={isDeleting}>
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Permanently Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
