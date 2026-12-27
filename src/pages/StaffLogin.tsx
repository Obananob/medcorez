import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Cross, Loader2, Hospital } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

const loginSchema = z.object({
    email: z.string().email("Invalid email address"),
    password: z.string().min(1, "Password is required"),
});

export default function StaffLogin() {
    const { slug } = useParams<{ slug: string }>();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    // Hospital branding state
    const [hospitalId, setHospitalId] = useState<string | null>(null);
    const [hospitalName, setHospitalName] = useState<string | null>(null);
    const [logoUrl, setLogoUrl] = useState<string | null>(null);
    const [hospitalStatus, setHospitalStatus] = useState<string>("active");
    const [primaryColor, setPrimaryColor] = useState<string>("#2E75B6");
    const [isFetchingSubdomain, setIsFetchingSubdomain] = useState(true);

    const { signIn } = useAuth();
    const { toast } = useToast();
    const navigate = useNavigate();

    // Fetch hospital data based on slug
    useEffect(() => {
        async function loadHospitalData() {
            if (!slug) {
                setIsFetchingSubdomain(false);
                return;
            }

            try {
                const cleanSlug = decodeURIComponent(slug).trim().toLowerCase();
                const { data, error } = await (supabase.rpc as any)("get_organization_by_slug", {
                    p_slug: cleanSlug,
                });

                const orgRecord = Array.isArray(data) ? data[0] : data;

                if (error || !orgRecord) {
                    console.error("Could not find hospital slug:", error);
                    toast({
                        title: "Hospital Not Found",
                        description: "We couldn't find a registered hospital with this URL.",
                        variant: "destructive"
                    });
                } else {
                    setHospitalId(orgRecord.id);
                    setHospitalName(orgRecord.name);
                    setHospitalStatus(orgRecord.status || "active");
                    if (orgRecord.logo_url) setLogoUrl(orgRecord.logo_url);
                    if (orgRecord.primary_color) setPrimaryColor(orgRecord.primary_color);
                }
            } catch (err) {
                console.error("Error fetching hospital", err);
            } finally {
                setIsFetchingSubdomain(false);
            }
        }

        loadHospitalData();
    }, [slug, toast]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrors({});

        const validation = loginSchema.safeParse({ email, password });

        if (!validation.success) {
            const fieldErrors: Record<string, string> = {};
            validation.error.errors.forEach((err) => {
                if (err.path[0]) {
                    fieldErrors[err.path[0] as string] = err.message;
                }
            });
            setErrors(fieldErrors);
            return;
        }

        setIsLoading(true);

        try {
            const { error } = await signIn(email, password);

            if (error) {
                toast({
                    title: "Login failed",
                    description: "Invalid email or password. Please try again.",
                    variant: "destructive",
                });
                setIsLoading(false);
                return;
            }

            // Cross-Organization Security Check
            const { data: userData } = await supabase.auth.getUser();
            if (userData?.user) {
                const { data: profileData } = await supabase
                    .from("profiles")
                    .select("organization_id, role")
                    .eq("id", userData.user.id)
                    .single();

                if (!hospitalId || !profileData || profileData.organization_id !== hospitalId) {
                    await supabase.auth.signOut();
                    toast({
                        title: "Access Denied",
                        description: "You are not registered with this hospital.",
                        variant: "destructive",
                    });
                    setIsLoading(false);
                    return;
                }

                toast({
                    title: "Welcome back!",
                    description: "Redirecting to dashboard...",
                });

                // Check staff role and redirect
                const role = profileData?.role;
                if (role && ["admin", "doctor", "nurse", "pharmacist", "receptionist", "lab_scientist"].includes(role)) {
                    navigate("/dashboard");
                } else {
                    navigate("/dashboard");
                }
            }
        } catch (error) {
            toast({
                title: "Error",
                description: "An unexpected error occurred. Please try again.",
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    if (isFetchingSubdomain) {
        return (
            <div className="min-h-screen bg-secondary flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    // If they somehow navigated to a dead slug
    if (!hospitalName) {
        return (
            <div className="min-h-screen bg-secondary flex items-center justify-center p-4">
                <Card className="w-full max-w-md text-center py-12">
                    <Hospital className="mx-auto h-16 w-16 text-muted-foreground mb-4 opacity-50" />
                    <h2 className="text-2xl font-bold mb-2">Hospital Not Found</h2>
                    <p className="text-muted-foreground mb-6">
                        The url `/{slug}` does not match any registered facility.
                    </p>
                    <Button onClick={() => navigate("/")} variant="outline">
                        Return Home
                    </Button>
                </Card>
            </div>
        );
    }

    // Handle paused or restricted accounts
    if (hospitalStatus === 'paused' || hospitalStatus === 'restricted') {
        return (
            <div className="min-h-screen bg-secondary flex items-center justify-center p-4">
                <Card className="w-full max-w-md text-center py-12">
                    <div className="mx-auto h-16 w-16 bg-destructive/10 rounded-full flex items-center justify-center mb-4">
                        <Cross className="h-8 w-8 text-destructive" />
                    </div>
                    <h2 className="text-2xl font-bold mb-2">Account suspended</h2>
                    <p className="text-muted-foreground mb-6">
                        This hospital's account is currently suspended or restricted. <br />
                        Please contact support for more information.
                    </p>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-secondary flex items-center justify-center p-4 relative overflow-hidden">

            {/* Decorative Background Blob using the Hospital's Theme Color */}
            <div
                className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full blur-[120px] opacity-20 pointer-events-none"
                style={{ backgroundColor: primaryColor }}
            />
            <div
                className="absolute bottom-[-10%] right-[-10%] w-[400px] h-[400px] rounded-full blur-[100px] opacity-20 pointer-events-none"
                style={{ backgroundColor: primaryColor }}
            />

            <Card className="w-full max-w-md relative z-10 border-border/50 shadow-2xl backdrop-blur-xl bg-card/95">
                <CardHeader className="text-center pb-8 pt-8">
                    <div className="flex justify-center mb-6">
                        {logoUrl ? (
                            <div className="w-20 h-20 rounded-2xl shadow-sm overflow-hidden flex items-center justify-center bg-white border border-border/50">
                                <img src={logoUrl} alt={`${hospitalName} logo`} className="w-full h-full object-contain" />
                            </div>
                        ) : (
                            <div
                                className="p-3 rounded-2xl shadow-sm"
                                style={{ backgroundColor: `${primaryColor}15` }} // 15% opacity hex
                            >
                                <Cross
                                    className="h-10 w-10"
                                    strokeWidth={2.5}
                                    style={{ color: primaryColor }}
                                />
                            </div>
                        )}
                    </div>
                    <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
                        {hospitalName}
                    </CardTitle>
                    <CardDescription className="text-base mt-2">
                        Staff Portal Login
                    </CardDescription>
                </CardHeader>
                <CardContent className="pb-8">
                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                placeholder="staff@hospital.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                disabled={isLoading}
                                className="h-11"
                            />
                            {errors.email && (
                                <p className="text-sm text-destructive">{errors.email}</p>
                            )}
                        </div>
                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <Label htmlFor="password">Password</Label>
                            </div>
                            <PasswordInput
                                id="password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                disabled={isLoading}
                                className="h-11"
                            />
                            {errors.password && (
                                <p className="text-sm text-destructive">{errors.password}</p>
                            )}
                        </div>

                        <Button
                            type="submit"
                            className="w-full h-11 text-base font-medium mt-4 transition-all hover:brightness-110"
                            disabled={isLoading}
                            style={{ backgroundColor: primaryColor, color: '#ffffff' }}
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                    Authenticating...
                                </>
                            ) : (
                                "Sign In"
                            )}
                        </Button>
                    </form>

                    <div className="mt-8 text-center text-sm text-muted-foreground border-t border-border pt-6">
                        <span>Powered by </span>
                        <Link to="/" className="font-semibold text-foreground hover:underline">
                            MedCore
                        </Link>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
