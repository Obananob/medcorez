import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Users,
  Calendar,
  FileText,
  BedDouble,
  TrendingUp,
  TrendingDown,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import { useOffline } from "@/contexts/OfflineContext";
import { cacheGetTable } from "@/lib/offlineDb";
import { isLikelyNetworkError } from "@/lib/offlineSync";
import { useNavigate } from "react-router-dom";
import {
  format,
  startOfDay,
  endOfDay,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addMonths,
  subMonths,
  subDays,
  subYears,
  getDay,
  isToday,
} from "date-fns";
import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from "recharts";

function computeDelta(todayCount: number, yesterdayCount: number): {
  label: string;
  subtitle: string;
  up: boolean;
} {
  if (todayCount === 0 && yesterdayCount === 0) {
    return { label: "0%", subtitle: "No activity yet today", up: true };
  }
  const diff = todayCount - yesterdayCount;
  if (yesterdayCount === 0) {
    return {
      label: `+${todayCount}`,
      subtitle: `${todayCount} new today`,
      up: true,
    };
  }
  const pct = Math.round((diff / yesterdayCount) * 100);
  const sign = pct > 0 ? "+" : "";
  return {
    label: `${sign}${pct}%`,
    subtitle:
      diff === 0
        ? "Same as yesterday"
        : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than yesterday`,
    up: diff >= 0,
  };
}

export function AdminDashboard() {
  const today = new Date();
  const yesterday = subDays(today, 1);
  const { profile } = useAuth();
  const { currencySymbol } = useOrganization();
  const { isOnline } = useOffline();
  const navigate = useNavigate();
  const orgId = profile?.organization_id || null;
  const [calendarMonth, setCalendarMonth] = useState(today);
  const [revenueView, setRevenueView] = useState<"Week" | "Month" | "Year">("Week");

  // Fetch patients totals + today vs yesterday registrations
  const { data: patientMetrics, isLoading: loadingPatients } = useQuery({
    queryKey: ["admin-dash-patients", orgId],
    queryFn: async () => {
      if (!orgId) return { total: 0, today: 0, yesterday: 0 };
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "patients");
        const tStart = startOfDay(today).toISOString();
        const tEnd = endOfDay(today).toISOString();
        const yStart = startOfDay(yesterday).toISOString();
        const yEnd = endOfDay(yesterday).toISOString();
        return {
          total: cached.length,
          today: cached.filter((p) => p.created_at >= tStart && p.created_at <= tEnd).length,
          yesterday: cached.filter((p) => p.created_at >= yStart && p.created_at <= yEnd).length,
        };
      }
      const [totalRes, todayRes, yesterdayRes] = await Promise.all([
        supabase.from("patients").select("*", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase
          .from("patients")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("created_at", startOfDay(today).toISOString())
          .lte("created_at", endOfDay(today).toISOString()),
        supabase
          .from("patients")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("created_at", startOfDay(yesterday).toISOString())
          .lte("created_at", endOfDay(yesterday).toISOString()),
      ]);
      if (totalRes.error) throw totalRes.error;
      return {
        total: totalRes.count || 0,
        today: todayRes.count || 0,
        yesterday: yesterdayRes.count || 0,
      };
    },
    enabled: !!orgId,
  });

  // Fetch today's vs yesterday's appointments
  const { data: appointmentMetrics, isLoading: loadingTodayApts } = useQuery({
    queryKey: ["admin-dash-today-apts", orgId],
    queryFn: async () => {
      if (!orgId) return { today: 0, yesterday: 0 };
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "appointments");
        const tStart = startOfDay(today).toISOString();
        const tEnd = endOfDay(today).toISOString();
        const yStart = startOfDay(yesterday).toISOString();
        const yEnd = endOfDay(yesterday).toISOString();
        return {
          today: cached.filter((a) => a.appointment_date >= tStart && a.appointment_date <= tEnd).length,
          yesterday: cached.filter((a) => a.appointment_date >= yStart && a.appointment_date <= yEnd).length,
        };
      }
      const [todayRes, yesterdayRes] = await Promise.all([
        supabase
          .from("appointments")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("appointment_date", startOfDay(today).toISOString())
          .lte("appointment_date", endOfDay(today).toISOString()),
        supabase
          .from("appointments")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("appointment_date", startOfDay(yesterday).toISOString())
          .lte("appointment_date", endOfDay(yesterday).toISOString()),
      ]);
      if (todayRes.error) throw todayRes.error;
      return {
        today: todayRes.count || 0,
        yesterday: yesterdayRes.count || 0,
      };
    },
    enabled: !!orgId,
  });

  // Fetch invoices total + today vs yesterday
  const { data: invoiceMetrics, isLoading: loadingInvoices } = useQuery({
    queryKey: ["admin-dash-invoices", orgId],
    queryFn: async () => {
      if (!orgId) return { total: 0, today: 0, yesterday: 0 };
      const [totalRes, todayRes, yesterdayRes] = await Promise.all([
        supabase.from("invoices").select("*", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase
          .from("invoices")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("created_at", startOfDay(today).toISOString())
          .lte("created_at", endOfDay(today).toISOString()),
        supabase
          .from("invoices")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .gte("created_at", startOfDay(yesterday).toISOString())
          .lte("created_at", endOfDay(yesterday).toISOString()),
      ]);
      if (totalRes.error) throw totalRes.error;
      return {
        total: totalRes.count || 0,
        today: todayRes.count || 0,
        yesterday: yesterdayRes.count || 0,
      };
    },
    enabled: !!orgId && isOnline,
  });

  // Fetch active vs total staff
  const { data: staffMetrics, isLoading: loadingStaff } = useQuery({
    queryKey: ["admin-dash-staff", orgId],
    queryFn: async () => {
      if (!orgId) return { active: 0, total: 0 };
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "staff");
        return {
          active: cached.filter((s) => s.is_active !== false).length,
          total: cached.length,
        };
      }
      const [activeRes, totalRes] = await Promise.all([
        supabase
          .from("staff")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("is_active", true),
        supabase.from("staff").select("*", { count: "exact", head: true }).eq("organization_id", orgId),
      ]);
      if (activeRes.error) throw activeRes.error;
      return {
        active: activeRes.count || 0,
        total: totalRes.count || 0,
      };
    },
    enabled: !!orgId,
  });

  // Fetch today's appointment list
  const { data: todayAppointmentsList, isLoading: loadingTodayList } = useQuery({
    queryKey: ["admin-dash-today-list", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const start = startOfDay(today).toISOString();
      const end = endOfDay(today).toISOString();
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "appointments");
        return cached
          .filter((a) => a.appointment_date >= start && a.appointment_date <= end)
          .sort((a, b) => (a.appointment_date || "").localeCompare(b.appointment_date || ""))
          .slice(0, 5);
      }
      try {
        const { data, error } = await supabase
          .from("appointments")
          .select(`
            id,
            appointment_date,
            reason_for_visit,
            status,
            patients (first_name, last_name),
            doctor:profiles!appointments_doctor_id_fkey (first_name, last_name)
          `)
          .eq("organization_id", orgId)
          .gte("appointment_date", start)
          .lte("appointment_date", end)
          .order("appointment_date", { ascending: true })
          .limit(5);
        if (error) throw error;
        return data || [];
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          const cached = await cacheGetTable<any>(orgId, "appointments");
          return cached.filter((a) => a.appointment_date >= start && a.appointment_date <= end).slice(0, 5);
        }
        throw err;
      }
    },
    enabled: !!orgId,
  });

  // Fetch recent patients (last 7 days registrations)
  const { data: recentPatients } = useQuery({
    queryKey: ["admin-dash-recent-patients", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const sevenDaysAgo = startOfDay(subDays(today, 6)).toISOString();
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "patients");
        return cached.filter((p) => p.created_at >= sevenDaysAgo);
      }
      const { data, error } = await supabase
        .from("patients")
        .select("created_at, gender")
        .eq("organization_id", orgId)
        .gte("created_at", sevenDaysAgo)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!orgId,
  });

  // Fetch revenue data dynamically matching selected Week / Month / Year view
  const { data: revenueData } = useQuery({
    queryKey: ["admin-dash-revenue", orgId, revenueView],
    queryFn: async () => {
      if (!orgId) return [];
      const rangeStart =
        revenueView === "Week"
          ? startOfDay(subDays(today, 6))
          : revenueView === "Month"
          ? startOfDay(subDays(today, 29))
          : startOfDay(subYears(today, 1));

      const { data, error } = await supabase
        .from("invoices")
        .select("total_amount, created_at, status")
        .eq("organization_id", orgId)
        .gte("created_at", rangeStart.toISOString())
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!orgId && isOnline,
  });

  // Fetch staff list for duty widget
  const { data: staffList } = useQuery({
    queryKey: ["admin-dash-staff-list", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      if (!isOnline) {
        const cached = await cacheGetTable<any>(orgId, "staff");
        return cached.filter((s) => s.is_active !== false).slice(0, 4);
      }
      const { data, error } = await supabase
        .from("staff")
        .select("id, first_name, last_name, role, is_active")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .limit(4);
      if (error) throw error;
      return data || [];
    },
    enabled: !!orgId,
  });

  // Build patient overview chart data (last 7 days)
  const patientChartData = (() => {
    const days: Record<string, { name: string; male: number; female: number; other: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const d = subDays(today, i);
      const key = format(d, "d MMM");
      days[key] = { name: key, male: 0, female: 0, other: 0 };
    }
    (recentPatients || []).forEach((p: any) => {
      const key = format(new Date(p.created_at), "d MMM");
      if (days[key]) {
        const g = (p.gender || "").toLowerCase();
        if (g === "male") days[key].male++;
        else if (g === "female") days[key].female++;
        else days[key].other++;
      }
    });
    return Object.values(days);
  })();

  // Build revenue chart data accurately by Week / Month / Year
  const revenueChartData = (() => {
    const buckets = new Map<string, { name: string; paid: number; unpaid: number }>();

    if (revenueView === "Week") {
      for (let i = 6; i >= 0; i--) {
        const d = subDays(today, i);
        const key = format(d, "yyyy-MM-dd");
        buckets.set(key, { name: format(d, "EEE d"), paid: 0, unpaid: 0 });
      }
      (revenueData || []).forEach((inv: any) => {
        const key = format(new Date(inv.created_at), "yyyy-MM-dd");
        const entry = buckets.get(key);
        if (entry) {
          if (inv.status === "paid") entry.paid += Number(inv.total_amount) || 0;
          else entry.unpaid += Number(inv.total_amount) || 0;
        }
      });
    } else if (revenueView === "Month") {
      for (let i = 29; i >= 0; i--) {
        const d = subDays(today, i);
        const key = format(d, "yyyy-MM-dd");
        buckets.set(key, { name: format(d, "d MMM"), paid: 0, unpaid: 0 });
      }
      (revenueData || []).forEach((inv: any) => {
        const key = format(new Date(inv.created_at), "yyyy-MM-dd");
        const entry = buckets.get(key);
        if (entry) {
          if (inv.status === "paid") entry.paid += Number(inv.total_amount) || 0;
          else entry.unpaid += Number(inv.total_amount) || 0;
        }
      });
    } else {
      for (let i = 11; i >= 0; i--) {
        const d = subMonths(today, i);
        const key = format(d, "yyyy-MM");
        buckets.set(key, { name: format(d, "MMM yy"), paid: 0, unpaid: 0 });
      }
      (revenueData || []).forEach((inv: any) => {
        const key = format(new Date(inv.created_at), "yyyy-MM");
        const entry = buckets.get(key);
        if (entry) {
          if (inv.status === "paid") entry.paid += Number(inv.total_amount) || 0;
          else entry.unpaid += Number(inv.total_amount) || 0;
        }
      });
    }

    return Array.from(buckets.values());
  })();

  // Calendar helpers
  const monthStart = startOfMonth(calendarMonth);
  const monthEnd = endOfMonth(calendarMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayOfWeek = getDay(monthStart);
  const dayHeaders = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const getStatusColor = (status: string | null) => {
    switch (status) {
      case "scheduled":
        return "bg-primary/10 text-primary border-primary/20";
      case "waiting":
        return "bg-warning/10 text-warning border-warning/20";
      case "in_progress":
        return "bg-accent text-accent-foreground border-accent";
      case "completed":
        return "bg-success/10 text-success border-success/20";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const invDelta = computeDelta(invoiceMetrics?.today || 0, invoiceMetrics?.yesterday || 0);
  const patDelta = computeDelta(patientMetrics?.today || 0, patientMetrics?.yesterday || 0);
  const aptDelta = computeDelta(appointmentMetrics?.today || 0, appointmentMetrics?.yesterday || 0);
  const activeStaffCount = staffMetrics?.active || 0;
  const totalStaffCount = staffMetrics?.total || 0;

  const statCards = [
    {
      title: "Total Invoices",
      value: invoiceMetrics?.total ?? 0,
      loading: loadingInvoices,
      icon: FileText,
      trend: invDelta.label,
      trendUp: invDelta.up,
      subtitle: `${invoiceMetrics?.today || 0} created today (${invDelta.subtitle.toLowerCase()})`,
    },
    {
      title: "Total Patients",
      value: patientMetrics?.total ?? 0,
      loading: loadingPatients,
      icon: Users,
      trend: patDelta.label,
      trendUp: patDelta.up,
      subtitle: `${patientMetrics?.today || 0} registered today`,
    },
    {
      title: "Today's Visits",
      value: appointmentMetrics?.today ?? 0,
      loading: loadingTodayApts,
      icon: Calendar,
      trend: aptDelta.label,
      trendUp: aptDelta.up,
      subtitle: aptDelta.subtitle,
    },
    {
      title: "Active Staff",
      value: activeStaffCount,
      loading: loadingStaff,
      icon: BedDouble,
      trend: `${totalStaffCount > 0 ? Math.round((activeStaffCount / totalStaffCount) * 100) : 0}%`,
      trendUp: true,
      subtitle: `${activeStaffCount} of ${totalStaffCount} active accounts`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Welcome back, {profile?.first_name || "Admin"}
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Live facility metrics and today's clinical activity.
        </p>
      </div>

      {/* Top row: Stat cards + Calendar */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-[1fr_300px]">
        {/* Stat cards */}
        <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
          {statCards.map((stat) => (
            <Card key={stat.title} className="relative overflow-hidden hover:shadow-md transition-shadow border-border/50">
              <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                    <stat.icon className="h-4 w-4 text-primary" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">{stat.title}</span>
                </div>
                <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent className="px-4 pb-4 pt-1">
                <div className="flex items-end justify-between">
                  {stat.loading ? (
                    <Skeleton className="h-8 w-16" />
                  ) : (
                    <span className="text-2xl font-bold text-foreground">
                      {stat.value?.toLocaleString() || "0"}
                    </span>
                  )}
                  <Badge
                    variant="outline"
                    className={`text-[10px] px-1.5 py-0.5 font-medium ${
                      stat.trendUp
                        ? "text-success border-success/30 bg-success/10"
                        : "text-destructive border-destructive/30 bg-destructive/10"
                    }`}
                  >
                    {stat.trendUp ? (
                      <TrendingUp className="h-3 w-3 mr-0.5" />
                    ) : (
                      <TrendingDown className="h-3 w-3 mr-0.5" />
                    )}
                    {stat.trend}
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">{stat.subtitle}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Mini Calendar */}
        <Card className="border-border/50 row-span-1">
          <CardHeader className="pb-2 px-4 pt-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                {format(calendarMonth, "MMMM yyyy")}
              </CardTitle>
              <div className="flex gap-1">
                <button
                  onClick={() => setCalendarMonth(subMonths(calendarMonth, 1))}
                  className="h-6 w-6 rounded flex items-center justify-center hover:bg-muted text-muted-foreground"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setCalendarMonth(addMonths(calendarMonth, 1))}
                  className="h-6 w-6 rounded flex items-center justify-center hover:bg-muted text-muted-foreground"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="grid grid-cols-7 gap-0">
              {dayHeaders.map((d) => (
                <div key={d} className="text-center text-[10px] font-medium text-muted-foreground py-1">
                  {d}
                </div>
              ))}
              {Array.from({ length: startDayOfWeek }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {calendarDays.map((day) => (
                <button
                  key={day.toISOString()}
                  className={`text-center text-xs py-1.5 rounded-md transition-colors ${
                    isToday(day)
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  {format(day, "d")}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
        {/* Patient Overview Chart */}
        <Card className="border-border/50">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold">Patient Overview</CardTitle>
                <p className="text-xs text-muted-foreground">Last 7 days registrations</p>
              </div>
              <div className="flex gap-3 text-xs">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-primary" /> Male
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-success" /> Female
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-muted-foreground" /> Other
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={patientChartData} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="male" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="female" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="other" fill="hsl(var(--muted-foreground))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Revenue Chart */}
        <Card className="border-border/50">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold">Revenue ({currencySymbol})</CardTitle>
                <div className="flex gap-3 text-xs mt-1">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-primary" /> Paid
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-destructive/60" /> Unpaid
                  </span>
                </div>
              </div>
              <div className="flex bg-muted rounded-lg p-0.5">
                {(["Week", "Month", "Year"] as const).map((view) => (
                  <button
                    key={view}
                    onClick={() => setRevenueView(view)}
                    className={`text-xs px-3 py-1 rounded-md transition-colors ${
                      revenueView === view
                        ? "bg-card text-foreground shadow-sm font-medium"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {view}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChartData}>
                  <defs>
                    <linearGradient id="incomeGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value: number) => `${currencySymbol}${Number(value).toLocaleString()}`}
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="paid"
                    name="Paid"
                    stroke="hsl(var(--primary))"
                    fill="url(#incomeGradient)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="unpaid"
                    name="Unpaid"
                    stroke="hsl(var(--destructive))"
                    fill="transparent"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom row: Today's Schedule + Staff */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        {/* Today's Schedule */}
        <Card className="lg:col-span-2 border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                Today's Schedule
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7"
                onClick={() => navigate("/appointments")}
              >
                View All
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loadingTodayList ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                ))}
              </div>
            ) : todayAppointmentsList && todayAppointmentsList.length > 0 ? (
              <div className="space-y-2">
                {todayAppointmentsList.map((apt: any) => (
                  <div
                    key={apt.id}
                    className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors cursor-pointer group"
                    onClick={() => navigate(`/consultation/${apt.id}`)}
                  >
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <span className="text-sm font-semibold text-primary">
                        {apt.patients?.first_name?.[0]}
                        {apt.patients?.last_name?.[0]}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {apt.patients?.first_name} {apt.patients?.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {format(new Date(apt.appointment_date), "h:mm a")}
                        {apt.doctor && ` • Dr. ${apt.doctor.first_name}`}
                        {apt.reason_for_visit && ` • ${apt.reason_for_visit}`}
                      </p>
                    </div>
                    <Badge variant="outline" className={`text-[10px] shrink-0 ${getStatusColor(apt.status)}`}>
                      {apt.status}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-10">
                <Calendar className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">No appointments today</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => navigate("/appointments")}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Schedule Appointment
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Staff Directory Preview */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">Active Staff</CardTitle>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => navigate("/staff")}>
                Manage
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {staffList && staffList.length > 0 ? (
              <div className="space-y-3">
                {staffList.map((staff: any) => (
                  <div key={staff.id} className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <span className="text-xs font-semibold text-primary">
                        {staff.first_name[0]}{staff.last_name[0]}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {staff.role === "doctor" ? "Dr. " : ""}
                        {staff.first_name} {staff.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground capitalize">{staff.role?.replace("_", " ")}</p>
                    </div>
                    <Badge variant="outline" className="text-[10px] text-success border-success/30 bg-success/10">
                      Active
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Users className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">No active staff</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
