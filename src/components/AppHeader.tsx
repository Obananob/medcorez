import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { RoleSwitcher } from "@/components/RoleSwitcher";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";

export function AppHeader() {
  return (
    <div className="sticky top-0 z-40">
      <ImpersonationBanner />
      <header className="bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="flex items-center gap-4 px-4 h-16">
          <SidebarTrigger />

          <div className="flex-1 max-w-xl">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search patients, appointments, staff..."
                className="pl-10 bg-muted/50"
              />
            </div>
          </div>

          <div className="flex items-center gap-4 ml-auto">
            <RoleSwitcher />
          </div>
        </div>
      </header>
    </div>
  );
}
