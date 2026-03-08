import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FlaskConical,
  TestTube,
  CheckCircle,
  Clock,
  Search,
  ArrowRight,
  Loader2,
  MoreHorizontal,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "./EmptyState";
import { format } from "date-fns";

export function LabDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchMRN, setSearchMRN] = useState("");
  const [searchResult, setSearchResult] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const { data: stats, isLoading } = useQuery({
    queryKey: ["lab-stats", profile?.organization_id],
    queryFn: async () => {
      if (!profile?.organization_id) return null;
      const { count: pending } = await supabase.from("lab_requests").select("*", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "pending");
      const { count: collected } = await supabase.from("lab_requests").select("*", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "collected").gte("sample_collected_at", today.toISOString()).lt("sample_collected_at", tomorrow.toISOString());
      const { count: completed } = await supabase.from("lab_requests").select("*", { count: "exact", head: true }).eq("organization_id", profile.organization_id).eq("status", "completed").gte("completed_at", today.toISOString()).lt("completed_at", tomorrow.toISOString());
      return { pending: pending || 0, collected: collected || 0, completed: completed || 0 };
    },
    enabled: !!profile?.organization_id,
  });

  const { data: recentPending } = useQuery({
    queryKey: ["lab-recent-pending", profile?.organization_id],
    queryFn: async () => {
      if (!profile?.organization_id) return [];
      const { data, error } = await supabase.from("lab_requests").select(`*, patients:patient_id (first_name, last_name, medical_record_number)`).eq("organization_id", profile.organization_id).in("status", ["pending", "collected"]).order("created_at", { ascending: false }).limit(5);
      if (error) throw error;
      return data || [];
    },
    enabled: !!profile?.organization_id,
  });

  const handleSearch = async () => {
    if (!searchMRN.trim() || !profile?.organization_id) return;
    setIsSearching(true);
    try {
      const { data: patient } = await supabase.from("patients").select("id, first_name, last_name, medical_record_number").eq("organization_id", profile.organization_id).ilike("medical_record_number", `%${searchMRN}%`).maybeSingle();
      if (patient) {
        const { data: labRequests } = await supabase.from("lab_requests").select("*").eq("patient_id", patient.id).in("status", ["pending", "collected"]);
        setSearchResult({ patient, pendingTests: labRequests?.length || 0 });
      } else {
        setSearchResult({ notFound: true });
      }
    } catch (error) { console.error("Search error:", error); }
    finally { setIsSearching(false); }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending": return "text-warning border-warning/30 bg-warning/10";
      case "collected": return "text-primary border-primary/30 bg-primary/10";
      case "completed": return "text-success border-success/30 bg-success/10";
      default: return "text-muted-foreground";
    }
  };

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  const statCards = [
    { title: "Pending Tests", value: stats?.pending || 0, icon: Clock, color: "text-warning", bgColor: "bg-warning/10", subtitle: "Awaiting collection" },
    { title: "Samples Collected", value: stats?.collected || 0, icon: TestTube, color: "text-primary", bgColor: "bg-primary/10", subtitle: "Collected today" },
    { title: "Results Completed", value: stats?.completed || 0, icon: CheckCircle, color: "text-success", bgColor: "bg-success/10", subtitle: "Completed today" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Lab Dashboard 🧪</h1>
        <p className="text-sm text-muted-foreground mt-1">Your lab activity overview for today.</p>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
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
              <span className="text-2xl font-bold text-foreground">{stat.value}</span>
              <p className="text-[11px] text-muted-foreground mt-1">{stat.subtitle}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Search */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Search className="h-4 w-4 text-primary" /> Quick Patient Search
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input placeholder="Enter Patient MRN (e.g., 2025-0001)" value={searchMRN} onChange={(e) => setSearchMRN(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleSearch()} className="h-9" />
            <Button size="sm" className="h-9" onClick={handleSearch} disabled={isSearching}>
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
            </Button>
          </div>
          {searchResult && (
            <div className="p-3 rounded-xl border bg-muted/40">
              {searchResult.notFound ? (
                <p className="text-sm text-muted-foreground">No patient found.</p>
              ) : (
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">{searchResult.patient.first_name} {searchResult.patient.last_name}</p>
                    <p className="text-xs text-muted-foreground">MRN: {searchResult.patient.medical_record_number}</p>
                    <p className="text-xs mt-1"><span className="font-medium text-warning">{searchResult.pendingTests}</span> pending request(s)</p>
                  </div>
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => navigate(`/patients/${searchResult.patient.id}`)}>View Profile</Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Pending Requests */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold">Recent Lab Requests</CardTitle>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => navigate("/lab-workspace")}>View All <ArrowRight className="ml-1 h-3 w-3" /></Button>
          </div>
        </CardHeader>
        <CardContent>
          {recentPending && recentPending.length > 0 ? (
            <div className="space-y-2">
              {recentPending.map((request: any) => (
                <div key={request.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors">
                  <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <FlaskConical className="h-4 w-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{request.patients?.first_name} {request.patients?.last_name}</p>
                    <p className="text-xs text-muted-foreground">{request.test_name} • {request.category}</p>
                    <p className="text-[10px] text-muted-foreground">{format(new Date(request.created_at), "MMM d, h:mm a")}</p>
                  </div>
                  <Badge variant="outline" className={`text-[10px] shrink-0 ${getStatusColor(request.status)}`}>{request.status}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={FlaskConical} title="No Pending Requests" description="All caught up!" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
