import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Cross, Loader2, Upload, CheckCircle, Copy, Check } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

const COUNTRIES = [
  { code: "US", name: "United States", currency: "$" },
  { code: "NG", name: "Nigeria", currency: "₦" },
  { code: "GB", name: "United Kingdom", currency: "£" },
  { code: "EU", name: "European Union", currency: "€" },
  { code: "IN", name: "India", currency: "₹" },
  { code: "JP", name: "Japan", currency: "¥" },
  { code: "CA", name: "Canada", currency: "C$" },
  { code: "AU", name: "Australia", currency: "A$" },
  { code: "GH", name: "Ghana", currency: "₵" },
  { code: "KE", name: "Kenya", currency: "KSh" },
  { code: "ZA", name: "South Africa", currency: "R" },
];

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

const registerSchema = z.object({
  hospitalName: z.string().min(2, "Hospital name must be at least 2 characters").max(100),
  hospitalType: z.string().min(1, "Please select a hospital type"),
  address: z.string().min(5, "Address must be at least 5 characters"),
  phone: z.string().min(5, "Please enter a valid phone number"),
  primaryColor: z.string().optional(),
  fullName: z.string().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().email("Invalid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters"),
  confirmPassword: z.string(),
  country: z.string().min(1, "Please select a country"),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

const Auth = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") === "register" ? "register" : "login";
  const [activeTab, setActiveTab] = useState(defaultTab);

  // Login State
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register State
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalType, setHospitalType] = useState("hospital");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#2E75B6");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [fullName, setFullName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [country, setCountry] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successData, setSuccessData] = useState<{ hospitalName: string; slug: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const { signIn, signUp, registerHospital } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Update URL purely for aesthetics/sharing without a reload
  useEffect(() => {
    setSearchParams({ tab: activeTab }, { replace: true });
  }, [activeTab, setSearchParams]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const validation = loginSchema.safeParse({ email: loginEmail, password: loginPassword });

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
      const { error } = await signIn(loginEmail, loginPassword);

      if (error) {
        if (error.message.includes("Invalid login credentials")) {
          toast({
            title: "Login failed",
            description: "Invalid email or password. Please try again.",
            variant: "destructive",
          });
        } else if (error.message.includes("Email not confirmed")) {
          toast({
            title: "Email not verified",
            description: "Please check your email and verify your account.",
            variant: "destructive",
          });
        } else {
          toast({
            title: "Login failed",
            description: error.message,
            variant: "destructive",
          });
        }
        setIsLoading(false);
        return;
      }

      toast({
        title: "Welcome back!",
        description: "Redirecting to dashboard...",
      });

      navigate("/dashboard");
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

  const selectedCountry = COUNTRIES.find(c => c.code === country);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const validation = registerSchema.safeParse({
      hospitalName,
      hospitalType,
      address,
      phone,
      primaryColor,
      fullName,
      email: registerEmail,
      password: registerPassword,
      confirmPassword,
      country,
    });

    if (!validation.success) {
      const fieldErrors: Record<string, string> = {};
      validation.error.errors.forEach((err) => {
        if (err.path[0]) {
          fieldErrors[err.path[0] as string] = err.message;
        }
      });
      setErrors(fieldErrors);
      // Scroll to top so they see the errors if they are high up
      window.scrollTo(0, 0);
      return;
    }

    setIsLoading(true);

    try {
      const nameParts = fullName.trim().split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      const { data, error: signUpError } = await signUp(registerEmail, registerPassword, {
        first_name: firstName,
        last_name: lastName,
      });

      if (signUpError) {
        if (signUpError.message.includes("already registered")) {
          toast({
            title: "Account exists",
            description: "An account with this email already exists."
          });
          setActiveTab("login"); // Auto switch them back to login
        } else {
          toast({
            title: "Registration failed",
            description: signUpError.message,
            variant: "destructive",
          });
        }
        setIsLoading(false);
        return;
      }

      if (!data?.user) {
        toast({
          title: "Registration failed",
          description: "Unable to create account. Please try again.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      let uploadedLogoUrl = undefined;

      // Handle logo upload if a file was selected
      if (logoFile) {
        const fileExt = logoFile.name.split('.').pop();
        const fileName = `${Math.random()}.${fileExt}`;
        const filePath = `${data.user.id}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('organization-logos')
          .upload(filePath, logoFile);

        if (uploadError) {
          toast({
            title: "Logo upload failed",
            description: uploadError.message,
            variant: "destructive",
          });
          // We won't block the actual registration, just proceed without logo
        } else {
          const { data: publicUrlData } = supabase.storage
            .from('organization-logos')
            .getPublicUrl(filePath);

          uploadedLogoUrl = publicUrlData.publicUrl;
        }
      }

      const { data: hospitalData, error: hospitalError } = await registerHospital(
        hospitalName,
        data.user.id,
        firstName,
        lastName,
        address,
        phone,
        hospitalType,
        primaryColor,
        uploadedLogoUrl
      );

      if (hospitalError) {
        toast({
          title: "Hospital registration failed",
          description: hospitalError.message,
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      if (selectedCountry) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("organization_id")
          .eq("id", data.user.id)
          .single();

        if (profile?.organization_id) {
          await supabase
            .from("organizations")
            .update({ currency_symbol: selectedCountry.currency })
            .eq("id", profile.organization_id);
        }
      }

      if (hospitalData && hospitalData.slug) {
        // Show success screen instead of navigating away
        setSuccessData({
          hospitalName,
          slug: hospitalData.slug
        });

        // Ensure visual state resolves cleanly
        setIsLoading(false);
        toast({
          title: "Registration successful!",
          description: "Hospital created.",
        });
      } else {
        // Fallback
        navigate("/dashboard");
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

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-background">

      {/* Left Column: Form Content */}
      <div className="w-full lg:w-[50%] flex-shrink-0 flex flex-col justify-center items-center p-6 sm:p-12 overflow-y-auto">
        <div className="w-full max-w-md mx-auto space-y-8 flex flex-col justify-center">

          {successData ? (
            <div className="text-center space-y-6">
              <div className="flex justify-center mb-6">
                <div className="h-20 w-20 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle className="h-10 w-10 text-green-600" />
                </div>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-foreground">
                Welcome to MedCore!
              </h1>
              <p className="text-lg text-muted-foreground">
                {successData.hospitalName} has been successfully registered.
                Here is your unique staff login portal:
              </p>

              <div className="bg-muted p-4 rounded-lg flex items-center justify-between border border-border mt-8">
                <span className="font-mono text-sm text-foreground truncate mr-4">
                  {window.location.origin}/h/{successData.slug}/login
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/h/${successData.slug}/login`);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                    toast({ description: "Link copied to clipboard!" });
                  }}
                >
                  {copiedLink ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>

              <Button
                className="w-full mt-8"
                size="lg"
                onClick={() => navigate("/dashboard")}
              >
                Go to Dashboard
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col space-y-2 text-center">
                <div className="flex justify-center mb-2">
                  <div className="flex justify-center items-center gap-2 cursor-pointer" onClick={() => navigate('/')}>
                    <div className="bg-primary p-2 rounded-lg">
                      <Cross className="h-6 w-6 text-primary-foreground" strokeWidth={2.5} />
                    </div>
                    <span className="text-2xl font-bold tracking-tight text-foreground">MedCore</span>
                  </div>
                </div>
                <h1 className="text-2xl font-semibold tracking-tight">
                  Hospital Management System
                </h1>
                <p className="text-sm text-muted-foreground">
                  Enter your credentials or register a new facility
                </p>
              </div>

              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <TabsList className="grid w-full grid-cols-2 mb-8">
                  <TabsTrigger value="login">Administrator Login</TabsTrigger>
                  <TabsTrigger value="register">Register Hospital</TabsTrigger>
                </TabsList>

                {/* Login Tab */}
                <TabsContent value="login" className="space-y-4">
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="loginEmail">Administrator Email</Label>
                      <Input
                        id="loginEmail"
                        type="email"
                        placeholder="doctor@hospital.com"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        required
                        disabled={isLoading}
                      />
                      {errors.email && (
                        <p className="text-sm text-destructive">{errors.email}</p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <Label htmlFor="loginPassword">Password</Label>
                        <button type="button" className="text-sm text-primary hover:underline" onClick={(e) => { e.preventDefault(); toast({ description: "Password reset coming soon!" }) }}>
                          Forgot password?
                        </button>
                      </div>
                      <Input
                        id="loginPassword"
                        type="password"
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        required
                        disabled={isLoading}
                      />
                      {errors.password && (
                        <p className="text-sm text-destructive">{errors.password}</p>
                      )}
                    </div>
                    <Button type="submit" className="w-full mt-2" size="lg" disabled={isLoading}>
                      {isLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Authenticating...
                        </>
                      ) : (
                        "Sign In to Hospital"
                      )}
                    </Button>
                  </form>
                </TabsContent>

                {/* Register Tab */}
                <TabsContent value="register">
                  <form onSubmit={handleRegisterSubmit} className="space-y-5">

                    <div className="space-y-4 rounded-lg bg-muted/50 p-4 border border-border">
                      <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">Facility Details</h3>

                      <div className="space-y-2">
                        <Label htmlFor="hospitalName">Hospital Name</Label>
                        <Input
                          id="hospitalName"
                          type="text"
                          placeholder="City General Hospital"
                          value={hospitalName}
                          onChange={(e) => setHospitalName(e.target.value)}
                          required
                          disabled={isLoading}
                        />
                        {errors.hospitalName && <p className="text-xs text-destructive">{errors.hospitalName}</p>}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="hospitalType">Facility Type</Label>
                        <Select value={hospitalType} onValueChange={setHospitalType} disabled={isLoading}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select facility type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="hospital">Hospital</SelectItem>
                            <SelectItem value="clinic">Clinic</SelectItem>
                            <SelectItem value="pharmacy">Pharmacy</SelectItem>
                            <SelectItem value="laboratory">Laboratory</SelectItem>
                          </SelectContent>
                        </Select>
                        {errors.hospitalType && <p className="text-xs text-destructive">{errors.hospitalType}</p>}
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="country">Country</Label>
                          <Select value={country} onValueChange={setCountry} disabled={isLoading}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              {COUNTRIES.map((c) => (
                                <SelectItem key={c.code} value={c.code}>
                                  {c.name} ({c.currency})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {errors.country && <p className="text-xs text-destructive">{errors.country}</p>}
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="phone">Phone Number</Label>
                          <Input
                            id="phone"
                            type="tel"
                            placeholder="+1 234..."
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            required
                            disabled={isLoading}
                          />
                          {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="address">Address</Label>
                        <Input
                          id="address"
                          type="text"
                          placeholder="123 Health Ave, City"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          required
                          disabled={isLoading}
                        />
                        {errors.address && <p className="text-xs text-destructive">{errors.address}</p>}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="primaryColor">Theme Color</Label>
                        <div className="flex gap-3">
                          <Input
                            id="primaryColor"
                            type="color"
                            value={primaryColor}
                            onChange={(e) => setPrimaryColor(e.target.value)}
                            disabled={isLoading}
                            className="w-16 h-10 p-1 cursor-pointer"
                          />
                          <Input
                            type="text"
                            value={primaryColor}
                            onChange={(e) => setPrimaryColor(e.target.value)}
                            disabled={isLoading}
                            className="flex-1 uppercase font-mono"
                            maxLength={7}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="logoFile">Hospital Logo (Optional)</Label>
                        <div className="flex items-center gap-4">
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full border-dashed border-2 py-8 text-muted-foreground"
                            onClick={() => document.getElementById("logoFile")?.click()}
                            disabled={isLoading}
                          >
                            <Upload className="mr-2 h-4 w-4" />
                            {logoFile ? logoFile.name : "Upload Logo Image"}
                          </Button>
                          <input
                            id="logoFile"
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) setLogoFile(file);
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4 rounded-lg bg-muted/50 p-4 border border-border">
                      <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">Admin Account</h3>

                      <div className="space-y-2">
                        <Label htmlFor="fullName">Admin Full Name</Label>
                        <Input
                          id="fullName"
                          type="text"
                          placeholder="Dr. John Smith"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                          disabled={isLoading}
                        />
                        {errors.fullName && <p className="text-xs text-destructive">{errors.fullName}</p>}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="registerEmail">Admin Email</Label>
                        <Input
                          id="registerEmail"
                          type="email"
                          placeholder="admin@hospital.com"
                          value={registerEmail}
                          onChange={(e) => setRegisterEmail(e.target.value)}
                          required
                          disabled={isLoading}
                        />
                        {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="registerPassword">Password</Label>
                          <Input
                            id="registerPassword"
                            type="password"
                            placeholder="••••••••"
                            value={registerPassword}
                            onChange={(e) => setRegisterPassword(e.target.value)}
                            required
                            disabled={isLoading}
                          />
                          {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="confirmPassword">Confirm Password</Label>
                          <Input
                            id="confirmPassword"
                            type="password"
                            placeholder="••••••••"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                            disabled={isLoading}
                          />
                          {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword}</p>}
                        </div>
                      </div>
                    </div>

                    <Button type="submit" className="w-full" size="lg" disabled={isLoading}>
                      {isLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Creating account...
                        </>
                      ) : (
                        "Register Hospital"
                      )}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
            </>
          )}

        </div>
      </div>

      {/* Right Column: Dynamic Background Image */}
      <div className="hidden lg:block relative w-[50%] flex-shrink-0 bg-muted">
        <div className="absolute inset-0 bg-primary/20 mix-blend-multiply z-10" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent h-1/2 z-20" />

        <img
          src="/hospital_login_bg.png"
          alt="Modern Hospital Interior"
          className="absolute inset-0 w-full h-full object-cover z-0"
        />

        <div className="absolute bottom-12 left-12 right-12 z-30 text-white">
          <Badge className="bg-primary hover:bg-primary/90 text-white mb-4 shadow-lg border-none px-4 py-1.5 text-sm">
            <Cross className="w-3.5 h-3.5 mr-2" />
            Enterprise Edition
          </Badge>
          <h2 className="text-4xl font-bold mb-3 tracking-tight">The Modern Standard for African Healthcare</h2>
          <p className="text-white/80 text-lg max-w-lg leading-relaxed">
            Join hundreds of cutting-edge facilities digitizing their operations, securing their patient records, and blocking revenue leaks with MedCore.
          </p>
        </div>
      </div>
    </div>
  );
}

export default Auth;
