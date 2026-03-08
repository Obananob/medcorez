import { useAuth } from "@/contexts/AuthContext";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { ShieldAlert } from "lucide-react";

const ROLES = [
    "admin",
    "doctor",
    "nurse",
    "pharmacist",
    "receptionist",
    "lab_scientist"
];

export function RoleSwitcher() {
    const { isSuperAdmin, mockRole, setMockRole, profile } = useAuth();

    // Only render the switcher if the logged-in user is a verified Super Admin
    if (!isSuperAdmin) {
        return null;
    }

    const currentRole = profile?.role || "Select Role";

    return (
        <div className="flex items-center gap-2">
            <div className="flex items-center text-xs text-muted-foreground bg-primary/10 px-2 py-1.5 flex-row gap-1 border border-primary/20 rounded-md">
                <ShieldAlert className="w-3 h-3 text-primary animate-pulse" />
                <span className="hidden sm:inline font-medium text-primary">Pretending to be:</span>
            </div>
            <Select
                value={mockRole || "none"}
                onValueChange={(val) => setMockRole(val === "none" ? null : val)}
            >
                <SelectTrigger className="w-[140px] h-8 text-xs border-primary/20 bg-primary/5">
                    <SelectValue placeholder={currentRole} />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="none" className="font-semibold text-primary">Original Role</SelectItem>
                    {ROLES.map((role) => (
                        <SelectItem key={role} value={role} className="capitalize">
                            {role.replace("_", " ")}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}
