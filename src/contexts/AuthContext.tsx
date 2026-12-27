import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { clearOrgOfflineData, kvGet, kvSet } from "@/lib/offlineDb";
import { isLikelyNetworkError } from "@/lib/offlineSync";

const AUTH_PROFILE_CACHE_PREFIX = "medcore_auth_profile:";
const AUTH_SA_CACHE_PREFIX = "medcore_auth_sa:";
const ORG_CACHE_PREFIX = "medcore_org_cache:";

interface Profile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  organization_id: string | null;
  role: string | null;
}

function saveCachedProfile(userId: string, profile: Profile, isSA: boolean) {
  try {
    localStorage.setItem(`${AUTH_PROFILE_CACHE_PREFIX}${userId}`, JSON.stringify(profile));
    localStorage.setItem(`${AUTH_SA_CACHE_PREFIX}${userId}`, JSON.stringify(isSA));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCachedProfile(userId: string): { profile: Profile | null; isSA: boolean } {
  try {
    const raw = localStorage.getItem(`${AUTH_PROFILE_CACHE_PREFIX}${userId}`);
    const saRaw = localStorage.getItem(`${AUTH_SA_CACHE_PREFIX}${userId}`);
    return {
      profile: raw ? (JSON.parse(raw) as Profile) : null,
      isSA: saRaw ? (JSON.parse(saRaw) as boolean) : false,
    };
  } catch {
    return { profile: null, isSA: false };
  }
}

function clearAuthAndOrgLocalStorage(userId?: string, orgId?: string | null) {
  try {
    if (userId) {
      localStorage.removeItem(`${AUTH_PROFILE_CACHE_PREFIX}${userId}`);
      localStorage.removeItem(`${AUTH_SA_CACHE_PREFIX}${userId}`);
    }
    if (orgId) {
      localStorage.removeItem(`${ORG_CACHE_PREFIX}${orgId}`);
      localStorage.removeItem(`medcore_ext_settings:${orgId}`);
    }
    localStorage.removeItem("superAdminMockRole");
    localStorage.removeItem("org_plan_cache");
    localStorage.removeItem("patient_count_cache");
    localStorage.removeItem("medcore_brand_color");
    // Remove any cached auth profile keys without touching theme/device settings
    Object.keys(localStorage).forEach((key) => {
      if (
        key.startsWith(AUTH_PROFILE_CACHE_PREFIX) ||
        key.startsWith(AUTH_SA_CACHE_PREFIX)
      ) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // Ignore storage errors
  }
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
    const cached = loadCachedProfile(userId);

    // If offline, immediately trust the last verified local profile snapshot instead of signing out!
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const idbProfile = cached.profile || (await kvGet<Profile>(`auth:${userId}:profile`));
      const idbSA = cached.isSA || (await kvGet<boolean>(`auth:${userId}:isSA`)) || false;
      if (idbProfile) {
        setIsSuperAdmin(idbSA);
        setProfile(isSAMock(idbProfile, idbSA, mockRole));
        return;
      }
    }

    try {
      // Check super admin status first
      const { data: superAdminData, error: saError } = await supabase
        .from("super_admins")
        .select("id")
        .eq("id", userId)
        .maybeSingle();

      if (saError && isLikelyNetworkError(saError)) {
        throw saError;
      }

      const isSA = !!superAdminData;
      setIsSuperAdmin(isSA);

      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (error && isLikelyNetworkError(error)) {
        throw error;
      }

      if (data) {
        // Store the real DB profile before applying super-admin mock role override
        saveCachedProfile(userId, data, isSA);
        kvSet(`auth:${userId}:profile`, data).catch(() => {});
        kvSet(`auth:${userId}:isSA`, isSA).catch(() => {});

        setProfile(isSAMock({ ...data }, isSA, mockRole));
      } else if (isSA) {
        const saProfile: Profile = {
          id: userId,
          first_name: "Super",
          last_name: "Admin",
          organization_id: null,
          role: "super_admin",
        };
        saveCachedProfile(userId, saProfile, true);
        setProfile(isSAMock({ ...saProfile }, true, mockRole));
      } else if (error) {
        // Non-network server error: keep cached profile if available rather than abruptly logging out
        if (cached.profile) {
          setIsSuperAdmin(cached.isSA);
          setProfile(isSAMock({ ...cached.profile }, cached.isSA, mockRole));
        } else {
          toast.error("Unable to verify account right now. Please try again.");
        }
      } else {
        // Confirmed online with no profile row and not a super admin
        await supabase.auth.signOut();
        clearAuthAndOrgLocalStorage(userId, cached.profile?.organization_id);
        setUser(null);
        setSession(null);
        setProfile(null);
        toast.error("Account setup incomplete. Please contact your administrator.");
      }
    } catch (err) {
      // Network/offline failure — fall back to cached profile so staff stay logged in offline!
      const idbProfile = cached.profile || (await kvGet<Profile>(`auth:${userId}:profile`));
      const idbSA = cached.isSA || (await kvGet<boolean>(`auth:${userId}:isSA`)) || false;
      if (idbProfile) {
        setIsSuperAdmin(idbSA);
        setProfile(isSAMock({ ...idbProfile }, idbSA, mockRole));
      } else {
        console.warn("Profile fetch failed offline with no cached snapshot:", err);
      }
    }
  };

  const isSAMock = (base: Profile, isSA: boolean, role: string | null): Profile => {
    if (isSA && role) {
      return { ...base, role };
    }
    return base;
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
    const prevUserId = user?.id;
    const prevOrgId = profile?.organization_id;
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore network errors on sign-out so staff can always lock/exit locally
    }
    // Clear only auth & cached PHI data — preserve device preferences like dark mode
    await clearOrgOfflineData(prevOrgId || undefined);
    clearAuthAndOrgLocalStorage(prevUserId, prevOrgId);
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
