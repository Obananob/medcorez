import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function SuperAdminRoute({ children }: { children: React.ReactNode }) {
    const { user, loading } = useAuth();
    const [isSuperAdmin, setIsSuperAdmin] = useState<boolean | null>(null);

    useEffect(() => {
        async function checkSuperAdmin() {
            if (!user) {
                setIsSuperAdmin(false);
                return;
            }

            const { data, error } = await supabase
                .from("super_admins")
                .select("id")
                .eq("id", user.id)
                .maybeSingle();

            if (error || !data) {
                setIsSuperAdmin(false);
            } else {
                setIsSuperAdmin(true);
            }
        }

        if (!loading) {
            checkSuperAdmin();
        }
    }, [user, loading]);

    if (loading || isSuperAdmin === null) {
        return (
            <div className="flex h-screen items-center justify-center bg-secondary">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (!user || !isSuperAdmin) {
        return <Navigate to="/auth" replace />;
    }

    return <>{children}</>;
}
