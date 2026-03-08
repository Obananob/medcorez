import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { format } from "date-fns";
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

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState<SuperAdminStats | null>(null);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [filteredHospitals, setFilteredHospitals] = useState<HospitalRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const { toast } = useToast();
  const [hospitalToDelete, setHospitalToDelete] = useState<HospitalRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
    } catch (error: unknown) {
      console.error("Error refreshing data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) { setFilteredHospitals(hospitals); return; }
    const q = searchQuery.toLowerCase();
    setFilteredHospitals(hospitals.filter(h => h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q)));
  }, [searchQuery, hospitals]);

  const handleUpdateStatus = async (hospitalId: string, newStatus: string) => {
    try {
      const { error } = await (supabase.rpc as any)("update_hospital_status", { target_org_id: hospitalId, new_status: newStatus });
      if (error) throw error;
      toast({ title: "Status Updated", description: `Hospital is now ${newStatus}.` });
      refreshData();
    } catch (error: unknown) {
      toast({ title: "Update Failed", description: error instanceof Error ? error.message : "Could not update.", variant: "destructive" });
    }
  };

  const handleDeleteHospital = async () => {
    if (!hospitalToDelete) return;
    setIsDeleting(true);
    try {
      const { error } = await (supabase.rpc as any)("delete_hospital", { target_org_id: hospitalToDelete.id });
      if (error) throw error;
      toast({ title: "Hospital Deleted", description: `${hospitalToDelete.name} has been permanently removed.` });
      setHospitalToDelete(null);
      refreshData();
    } catch (error: unknown) {
      toast({ title: "Deletion Failed", description: error instanceof Error ? error.message : "Failed.", variant: "destructive" });
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active": return <Badge variant="outline" className="text-[10px] text-success border-success/30 bg-success/10">Active</Badge>;
      case "paused": return <Badge variant="outline" className="text-[10px] text-warning border-warning/30 bg-warning/10">Paused</Badge>;
      case "restricted": return <Badge variant="destructive" className="text-[10px]">Restricted</Badge>;
      default: return <Badge variant="outline" className="text-[10px]">{status}</Badge>;
    }
  };

  const getPlanBadge = (plan: string) => {
    if (plan === "premium") return <Badge variant="outline" className="text-[10px] text-primary border-primary/30 bg-primary/10">Premium</Badge>;
    return <Badge variant="outline" className="text-[10px] text-muted-foreground">Freemium</Badge>;
  };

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
          <h1 className="text-2xl font-bold text-foreground">Platform Overview 🌐</h1>
          <p className="text-sm text-muted-foreground mt-1">Global metrics and hospital management.</p>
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

      {/* Hospitals Table */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <CardTitle className="text-sm font-semibold">Organizations Directory</CardTitle>
            <div className="relative w-full md:w-72">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search by name or slug..." className="pl-8 h-8 text-sm" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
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
                  <TableHead className="text-xs">Plan</TableHead>
                  <TableHead className="text-xs text-center">Staff</TableHead>
                  <TableHead className="text-xs text-center">Patients</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="text-xs">Registered</TableHead>
                  <TableHead className="text-xs text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={9} className="h-24 text-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground mx-auto" /></TableCell></TableRow>
                ) : filteredHospitals.length === 0 ? (
                  <TableRow><TableCell colSpan={9} className="h-24 text-center text-sm text-muted-foreground">No hospitals found.</TableCell></TableRow>
                ) : (
                  filteredHospitals.map((hospital) => (
                    <TableRow key={hospital.id} className="hover:bg-muted/30">
                      <TableCell className="font-medium text-sm">{hospital.name}</TableCell>
                      <TableCell>
                        <a href={`/h/${hospital.slug}/login`} target="_blank" rel="noopener noreferrer" className="text-xs font-mono bg-muted px-2 py-1 rounded-md text-primary hover:underline">
                          /h/{hospital.slug}
                        </a>
                      </TableCell>
                      <TableCell className="capitalize text-sm">{hospital.hospital_type}</TableCell>
                      <TableCell>{getPlanBadge(hospital.plan)}</TableCell>
                      <TableCell className="text-center text-sm">{hospital.staff_count}</TableCell>
                      <TableCell className="text-center text-sm">{hospital.patient_count}</TableCell>
                      <TableCell>{getStatusBadge(hospital.status)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{format(new Date(hospital.created_at), "MMM d, yyyy")}</TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-7 w-7 p-0"><MoreVertical className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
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
                            <DropdownMenuItem className="text-destructive focus:bg-destructive focus:text-destructive-foreground text-xs" onClick={() => setHospitalToDelete(hospital)}>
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
