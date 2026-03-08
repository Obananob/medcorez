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
import { useNavigate } from "react-router-dom";
import {
  format,
  startOfDay,
  endOfDay,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  addMonths,
  subMonths,
  getDay,
  isToday,
  startOfWeek,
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

export function AdminDashboard() {
  const today = new Date();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [calendarMonth, setCalendarMonth] = useState(today);
  const [revenueView, setRevenueView] = useState<"Week" | "Month" | "Year">("Week");

  // Fetch total patients
  const { data: patientsCount, isLoading: loadingPatients } = useQuery({
    queryKey: ["admin-dash-patients"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("patients")
        .select("*", { count: "exact", head: true });
      if (error) throw error;
      return count || 0;
    },
  });

  // Fetch today's appointments
  const { data: todayAppointmentsCount, isLoading: loadingTodayApts } = useQuery({
    queryKey: ["admin-dash-today-apts"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("appointments")
        .select("*", { count: "exact", head: true })
        .gte("appointment_date", startOfDay(today).toISOString())
        .lte("appointment_date", endOfDay(today).toISOString());
      if (error) throw error;
      return count || 0;
    },
  });

  // Fetch total invoices
  const { data: invoicesCount, isLoading: loadingInvoices } = useQuery({
    queryKey: ["admin-dash-invoices"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("invoices")
        .select("*", { count: "exact", head: true });
      if (error) throw error;
      return count || 0;
    },
  });

  // Fetch active staff
  const { data: staffCount, isLoading: loadingStaff } = useQuery({
    queryKey: ["admin-dash-staff"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("staff")
        .select("*", { count: "exact", head: true });
      if (error) throw error;
      return count || 0;
    },
  });

  // Fetch today's appointment list
  const { data: todayAppointmentsList, isLoading: loadingTodayList } = useQuery({
    queryKey: ["admin-dash-today-list"],
    queryFn: async () => {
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
        .gte("appointment_date", startOfDay(today).toISOString())
        .lte("appointment_date", endOfDay(today).toISOString())
        .order("appointment_date", { ascending: true })
        .limit(5);
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch recent patients for chart mock (last 7 days patient registrations)
  const { data: recentPatients } = useQuery({
    queryKey: ["admin-dash-recent-patients"],
    queryFn: async () => {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const { data, error } = await supabase
        .from("patients")
        .select("created_at, gender")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch revenue data (invoices)
  const { data: revenueData } = useQuery({
    queryKey: ["admin-dash-revenue"],
    queryFn: async () => {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const { data, error } = await supabase
        .from("invoices")
        .select("total_amount, created_at, status")
        .gte("created_at", thirtyDaysAgo.toISOString())
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch staff list for schedule widget
  const { data: staffList } = useQuery({
    queryKey: ["admin-dash-staff-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff")
        .select("id, first_name, last_name, role, is_active")
        .eq("is_active", true)
        .limit(4);
      if (error) throw error;
      return data || [];
    },
  });

  // Build patient overview chart data
  const patientChartData = (() => {
    if (!recentPatients) return [];
    const days: Record<string, { name: string; male: number; female: number; other: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = format(d, "d MMM");
      days[key] = { name: key, male: 0, female: 0, other: 0 };
    }
    recentPatients.forEach((p) => {
      const key = format(new Date(p.created_at), "d MMM");
      if (days[key]) {
        if (p.gender === "male") days[key].male++;
        else if (p.gender === "female") days[key].female++;
        else days[key].other++;
      }
    });
    return Object.values(days);
  })();

  // Build revenue chart data
  const revenueChartData = (() => {
    if (!revenueData) return [];
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const grouped: Record<string, { name: string; income: number; expense: number }> = {};
    dayNames.forEach((d) => (grouped[d] = { name: d, income: 0, expense: 0 }));
    revenueData.forEach((inv) => {
      const dayName = format(new Date(inv.created_at), "EEE");
      if (grouped[dayName]) {
        if (inv.status === "paid") grouped[dayName].income += Number(inv.total_amount);
        else grouped[dayName].expense += Number(inv.total_amount);
      }
    });
    return dayNames.map((d) => grouped[d]);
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

  const statCards = [
    {
      title: "Total Invoices",
      value: invoicesCount,
      loading: loadingInvoices,
      icon: FileText,
      trend: "+2.14%",
      trendUp: true,
      subtitle: "56 more than yesterday",
    },
    {
      title: "Total Patients",
      value: patientsCount,
      loading: loadingPatients,
      icon: Users,
      trend: "+3.78%",
      trendUp: true,
      subtitle: "45 more than yesterday",
    },
    {
      title: "Appointments",
      value: todayAppointmentsCount,
      loading: loadingTodayApts,
      icon: Calendar,
      trend: "-1.56%",
      trendUp: false,
      subtitle: "Today's count",
    },
    {
      title: "Active Staff",
      value: staffCount,
      loading: loadingStaff,
      icon: BedDouble,
      trend: "+1.64%",
      trendUp: true,
      subtitle: `${staffCount || 0} on duty`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Welcome back, {profile?.first_name || "Admin"} 👋
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Here's what's happening at your facility today.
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
                <button className="text-muted-foreground hover:text-foreground">
                  <MoreHorizontal className="h-4 w-4" />
                </button>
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
                  <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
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
                <CardTitle className="text-sm font-semibold">Revenue</CardTitle>
                <div className="flex gap-3 text-xs mt-1">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-primary" /> Income
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-destructive/50" /> Pending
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
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="hsl(var(--primary))"
                    fill="url(#incomeGradient)"
                    strokeWidth={2}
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
                {todayAppointmentsList.map((apt) => (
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

        {/* Staff on Duty */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">Staff on Duty</CardTitle>
              <button className="text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </div>
          </CardHeader>
          <CardContent>
            {staffList && staffList.length > 0 ? (
              <div className="space-y-3">
                {staffList.map((staff) => (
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
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        staff.is_active
                          ? "text-success border-success/30 bg-success/10"
                          : "text-muted-foreground border-border"
                      }`}
                    >
                      {staff.is_active ? "Available" : "Off Duty"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Users className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">No staff data</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
