import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface Profile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  organization_id: string | null;
  role: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isSuperAdmin: boolean;
  mockRole: string | null;
  setMockRole: (role: string | null) => void;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, metadata?: { first_name?: string; last_name?: string }) => Promise<{ error: Error | null; data: { user: User | null } | null }>;
  signOut: () => Promise<void>;
  registerHospital: (
    hospitalName: string,
    userId: string,
    firstName: string,
    lastName: string,
    address?: string,
    phone?: string,
    hospitalType?: string,
    primaryColor?: string,
    logoUrl?: string
  ) => Promise<{ data: any; error: Error | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // Initialize mockRole from localStorage if available
  const [mockRole, setMockRoleState] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("superAdminMockRole");
    }
    return null;
  });

  const setMockRole = (role: string | null) => {
    setMockRoleState(role);
    if (role) {
      localStorage.setItem("superAdminMockRole", role);
    } else {
      localStorage.removeItem("superAdminMockRole");
    }

    // Force a profile refetch so the DB-level context applies instantly
    if (user) {
      // Small delay to let the RPC complete before refetching
      setTimeout(() => fetchProfile(user.id), 300);
    }
  };

  useEffect(() => {
    let initialSessionHandled = false;

    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);

        if (session?.user) {
          // Always keep loading true until profile (and super admin status) is resolved
          setLoading(true);
          setTimeout(async () => {
            await fetchProfile(session.user.id);
            setLoading(false);
          }, 0);
        } else {
          setProfile(null);
          setIsSuperAdmin(false);
          setLoading(false);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        await fetchProfile(session.user.id);
      }
      initialSessionHandled = true;
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (userId: string) => {
    // Check super admin status first
    const { data: superAdminData } = await supabase
      .from("super_admins")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    const isSA = !!superAdminData;
    setIsSuperAdmin(isSA);

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (data) {
      // Overwrite role if they are a super admin and have chosen a mock string
      if (isSA && mockRole) {
        data.role = mockRole;
      }
      setProfile(data);
    } else if (isSA) {
      // Super admin without a profile row — set a minimal profile so they aren't signed out
      setProfile({
        id: userId,
        first_name: "Super",
        last_name: "Admin",
        organization_id: null,
        role: mockRole || "super_admin",
      });
    } else {
      // No profile row and not a super admin — sign out to prevent crash
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
      setProfile(null);
      toast.error("Account setup incomplete. Please contact your administrator.");
    }
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error };
  };

  const signUp = async (
    email: string,
    password: string,
    metadata?: { first_name?: string; last_name?: string }
  ) => {
    const redirectUrl = `${window.location.origin}/`;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: metadata,
      },
    });
    return { data, error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    // Clear all cached session data
    localStorage.clear();
    sessionStorage.clear();
    setUser(null);
    setSession(null);
    setProfile(null);
    setIsSuperAdmin(false);
    setMockRoleState(null);
  };

  const registerHospital = async (
    hospitalName: string,
    userId: string,
    firstName: string,
    lastName: string,
    address?: string,
    phone?: string,
    hospitalType?: string,
    primaryColor?: string,
    logoUrl?: string
  ) => {
    const { data, error } = await supabase.rpc("register_hospital", {
      hospital_name: hospitalName,
      user_id: userId,
      first_name: firstName,
      last_name: lastName,
      p_address: address,
      p_phone: phone,
      p_hospital_type: hospitalType,
      p_primary_color: primaryColor,
      p_logo_url: logoUrl
    });

    if (!error) {
      // Fetch the newly created profile
      await fetchProfile(userId);
    }

    return { data, error };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isSuperAdmin,
        mockRole,
        setMockRole,
        signIn,
        signUp,
        signOut,
        registerHospital,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
