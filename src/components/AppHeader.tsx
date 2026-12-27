import { SidebarTrigger } from "@/components/ui/sidebar";
import { RoleSwitcher } from "@/components/RoleSwitcher";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { SyncStatusIndicator } from "@/components/SyncStatusIndicator";

export function AppHeader() {
  return (
    <div className="sticky top-0 z-40">
      <ImpersonationBanner />
      <header className="bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="flex items-center gap-4 px-4 h-16">
          <SidebarTrigger />
          <div className="flex-1" />
          <div className="flex items-center gap-3 ml-auto">
            <SyncStatusIndicator />
            <RoleSwitcher />
          </div>
        </div>
      </header>
    </div>
  );
}
