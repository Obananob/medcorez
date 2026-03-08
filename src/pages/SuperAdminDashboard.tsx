import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Hospital, Activity, Clock, Users, User, Search, RefreshCw, MoreVertical, ShieldAlert, Trash2 } from "lucide-react";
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
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2 } from "lucide-react";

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

    // Dialog states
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
        const fetchDashboardData = async () => {
            setIsLoading(true);
            try {
                // Fetch Stats
                const { data: statsData, error: statsError } = await (supabase.rpc as any)("get_super_admin_stats");
                if (statsError) throw statsError;
                setStats(statsData as SuperAdminStats);

                // Fetch Hospitals
                const { data: hospData, error: hospError } = await (supabase.rpc as any)("get_super_admin_hospitals");
                if (hospError) throw hospError;
                setHospitals(hospData as HospitalRecord[]);
                setFilteredHospitals(hospData as HospitalRecord[]);
            } catch (error: unknown) {
                console.error("Error fetching super admin data:", error);
                toast({
                    title: "Failed to load dashboard",
                    description: error instanceof Error ? error.message : "Could not retrieve super admin statistics.",
                    variant: "destructive",
                });
            } finally {
                setIsLoading(false);
            }
        };

        fetchDashboardData();
    }, [toast]);

    // Filter hospitals locally
    useEffect(() => {
        if (!searchQuery.trim()) {
            setFilteredHospitals(hospitals);
            return;
        }
        const lowerQuery = searchQuery.toLowerCase();
        const filtered = hospitals.filter(
            (h) => h.name.toLowerCase().includes(lowerQuery) || h.slug.toLowerCase().includes(lowerQuery)
        );
        setFilteredHospitals(filtered);
    }, [searchQuery, hospitals]);


    const handleUpdateStatus = async (hospitalId: string, newStatus: string) => {
        try {
            const { error } = await (supabase.rpc as any)("update_hospital_status", {
                target_org_id: hospitalId,
                new_status: newStatus,
            });

            if (error) throw error;

            toast({
                title: "Status Updated",
                description: `Hospital is now ${newStatus}.`,
            });
            refreshData(); // Refresh list to reflect changes visually and in stats
        } catch (error: unknown) {
            toast({
                title: "Update Failed",
                description: error instanceof Error ? error.message : "Could not update hospital status.",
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
                description: `${hospitalToDelete.name} and all associated data has been permanently removed.`,
            });
            setHospitalToDelete(null);
            refreshData();
        } catch (error: unknown) {
            toast({
                title: "Deletion Failed",
                description: error instanceof Error ? error.message : "Failed to delete hospital.",
                variant: "destructive",
            });
        } finally {
            setIsDeleting(false);
        }
    };


    const getStatusBadge = (status: string) => {
        switch (status) {
            case "active":
                return <Badge className="bg-success text-success-foreground hover:bg-success/90">Active</Badge>;
            case "paused":
                return <Badge variant="secondary" className="bg-warning/20 text-warning-foreground hover:bg-warning/30">Paused</Badge>;
            case "restricted":
                return <Badge variant="destructive">Restricted</Badge>;
            default:
                return <Badge variant="outline">{status}</Badge>;
        }
    };

    const getPlanBadge = (plan: string) => {
        if (plan === "premium") {
            return <Badge className="bg-primary/20 text-primary hover:bg-primary/30 border-primary/30">Premium</Badge>;
        }
        return <Badge variant="outline" className="text-muted-foreground">Freemium</Badge>;
    };

    return (
        <div className="space-y-8 animate-in fade-in duration-500">

            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Platform Overview</h1>
                    <p className="text-muted-foreground mt-1">
                        Global metrics and hospital management capabilities.
                    </p>
                </div>
                <Button variant="outline" size="sm" onClick={refreshData} disabled={isLoading}>
                    <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
                    Refresh Data
                </Button>
            </div>

            {/* KPI Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Hospitals</CardTitle>
                        <Hospital className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{isLoading ? "-" : stats?.total_hospitals}</div>
                        <p className="text-xs text-muted-foreground mt-1">Registered facilities</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Active Hospitals</CardTitle>
                        <Activity className="h-4 w-4 text-success" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{isLoading ? "-" : stats?.active_hospitals}</div>
                        <p className="text-xs text-muted-foreground mt-1">Currently operating</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Restricted</CardTitle>
                        <ShieldAlert className="h-4 w-4 text-destructive" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{isLoading ? "-" : stats?.restricted_hospitals}</div>
                        <p className="text-xs text-muted-foreground mt-1">Paused or suspended</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Staff</CardTitle>
                        <Users className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{isLoading ? "-" : stats?.total_staff}</div>
                        <p className="text-xs text-muted-foreground mt-1">Across all organizations</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Patients</CardTitle>
                        <User className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{isLoading ? "-" : stats?.total_patients}</div>
                        <p className="text-xs text-muted-foreground mt-1">Global platform reach</p>
                    </CardContent>
                </Card>
            </div>

            {/* Hospitals Table Section */}
            <Card className="border-border/50 shadow-sm">
                <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4">
                    <div>
                        <CardTitle>Organizations Directory</CardTitle>
                    </div>
                    <div className="relative w-full md:w-72">
                        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Search by name or slug..."
                            className="pl-8"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border relative min-h-[400px]">
                        <ShadcnTable>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Hospital Name</TableHead>
                                    <TableHead>Portal URL</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Plan</TableHead>
                                    <TableHead className="text-center">Staff</TableHead>
                                    <TableHead className="text-center">Patients</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead>Registered</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    <TableRow>
                                        <TableCell colSpan={9} className="h-24 text-center">
                                            <div className="flex justify-center items-center h-full">
                                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : filteredHospitals.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={9} className="h-24 text-center text-muted-foreground">
                                            No hospitals found matching your search.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredHospitals.map((hospital) => (
                                        <TableRow key={hospital.id}>
                                            <TableCell className="font-medium">{hospital.name}</TableCell>
                                            <TableCell>
                                                <a
                                                    href={`/h/${hospital.slug}/login`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-xs font-mono bg-secondary px-2 py-1 rounded text-primary hover:underline cursor-pointer"
                                                >
                                                    /h/{hospital.slug}/login
                                                </a>
                                            </TableCell>
                                            <TableCell className="capitalize">{hospital.hospital_type}</TableCell>
                                            <TableCell>{getPlanBadge(hospital.plan)}</TableCell>
                                            <TableCell className="text-center">{hospital.staff_count}</TableCell>
                                            <TableCell className="text-center">{hospital.patient_count}</TableCell>
                                            <TableCell>{getStatusBadge(hospital.status)}</TableCell>
                                            <TableCell className="text-muted-foreground text-sm">
                                                {format(new Date(hospital.created_at), "MMM d, yyyy")}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button variant="ghost" className="h-8 w-8 p-0">
                                                            <span className="sr-only">Open menu</span>
                                                            <MoreVertical className="h-4 w-4" />
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end">
                                                        <DropdownMenuLabel>Manage Status</DropdownMenuLabel>

                                                        {hospital.status !== "active" && (
                                                            <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "active")}>
                                                                <Activity className="mr-2 h-4 w-4 text-success" />
                                                                Set Active
                                                            </DropdownMenuItem>
                                                        )}

                                                        {hospital.status !== "paused" && (
                                                            <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "paused")}>
                                                                <Clock className="mr-2 h-4 w-4 text-warning" />
                                                                Pause Service
                                                            </DropdownMenuItem>
                                                        )}

                                                        {hospital.status !== "restricted" && (
                                                            <DropdownMenuItem onClick={() => handleUpdateStatus(hospital.id, "restricted")}>
                                                                <ShieldAlert className="mr-2 h-4 w-4 text-destructive" />
                                                                Restrict Access
                                                            </DropdownMenuItem>
                                                        )}

                                                        <DropdownMenuSeparator />
                                                        <DropdownMenuItem
                                                            className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                                                            onClick={() => setHospitalToDelete(hospital)}
                                                        >
                                                            <Trash2 className="mr-2 h-4 w-4" />
                                                            Delete Organization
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

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={!!hospitalToDelete} onOpenChange={(open) => !open && setHospitalToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete <strong>{hospitalToDelete?.name}</strong> and all of its associated data from the servers, including all staff accounts, patient records, and appointments.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                        <Button
                            variant="destructive"
                            onClick={handleDeleteHospital}
                            disabled={isDeleting}
                        >
                            {isDeleting ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : null}
                            Permanently Delete
                        </Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

        </div>
    );
}
