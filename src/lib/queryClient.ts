import { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { logError } from "@/utils/errorLogger";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "always",
      retry: (failureCount, error) => {
        if (typeof navigator !== "undefined" && !navigator.onLine) return false;
        const msg = String(error?.message || "").toLowerCase();
        if (msg.includes("failed to fetch") || msg.includes("networkerror")) return failureCount < 1;
        return failureCount < 2;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 15000),
      staleTime: 1000 * 60, // 1 minute
      refetchOnWindowFocus: false,
      meta: {
        onError: (error: Error) => {
          if (typeof navigator !== "undefined" && navigator.onLine) {
            logError({
              type: "api_error",
              message: error.message,
            });
          }
        },
      },
    },
    mutations: {
      networkMode: "always",
      retry: 0,
      onError: (error: Error) => {
        toast.error("Action failed: " + error.message);
        if (typeof navigator !== "undefined" && navigator.onLine) {
          logError({
            type: "api_error",
            message: error.message,
          });
        }
      },
    },
  },
});

// Network status monitoring (primary visual indicator lives in AppHeader SyncStatusIndicator)
let isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

export function setupNetworkMonitoring(): void {
  window.addEventListener("online", () => {
    if (!isOnline) {
      isOnline = true;
      toast.success("Back online — syncing pending changes...");
      queryClient.invalidateQueries();
    }
  });

  window.addEventListener("offline", () => {
    isOnline = false;
    toast.warning("You are offline. Cached records remain available and changes will queue locally.");
  });
}
