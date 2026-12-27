import { Link, useNavigate } from "react-router-dom";
import { Hospital, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { RoleSwitcher } from "@/components/RoleSwitcher";

export function SuperAdminLayout({ children }: { children: React.ReactNode }) {
    const { signOut, mockRole } = useAuth();
    const navigate = useNavigate();

    const handleSignOut = async () => {
        await signOut();
        navigate("/auth");
    };

    return (
        <div className="min-h-screen bg-secondary/30 font-sans">
            {/* Top Navbar */}
            <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
                <div className="container mx-auto flex h-16 items-center justify-between px-4">
                    <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                            <ShieldAlert className="h-5 w-5 text-primary" />
                        </div>
                        <Link to="/super-admin" className="text-xl font-bold tracking-tight">
                            MedCore <span className="font-medium text-muted-foreground">Super Admin</span>
                        </Link>
                    </div>

                    <div className="flex items-center gap-4">
                        <RoleSwitcher />
                        {mockRole && (
                            <>
                                <div className="h-4 w-px bg-border flex-none hidden md:block" />
                                <Button variant="ghost" className="text-muted-foreground hover:text-foreground" asChild>
                                    <Link to="/dashboard">
                                        <Hospital className="mr-2 h-4 w-4" />
                                        Open Impersonated View
                                    </Link>
                                </Button>
                            </>
                        )}
                        <div className="h-4 w-px bg-border flex-none" />
                        <Button
                            variant="ghost"
                            className="text-muted-foreground hover:text-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={handleSignOut}
                        >
                            <LogOut className="mr-2 h-4 w-4" />
                            Sign Out
                        </Button>
                    </div>
                </div>
            </header>

            {/* Main Content Pane */}
            <main className="container mx-auto px-4 py-8">
                {children}
            </main>
        </div>
    );
}
