import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  OutboxItem,
  cacheGetCounts,
  clearOrgOfflineData,
  outboxDelete,
  outboxGetAll,
  outboxPut,
} from "@/lib/offlineDb";
import {
  EnqueueParams,
  enqueueOfflineMutation,
  getLastSyncedAt,
  processOutbox,
  syncOrganizationCache,
} from "@/lib/offlineSync";

interface OfflineContextType {
  isOnline: boolean;
  isSyncing: boolean;
  isCaching: boolean;
  outboxItems: OutboxItem[];
  pendingCount: number;
  conflictCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  cacheCounts: Record<string, number>;
  syncNow: () => Promise<void>;
  refreshCache: (silent?: boolean) => Promise<void>;
  clearCache: () => Promise<void>;
  queueMutation: (params: Omit<EnqueueParams, "organization_id" | "user_id">) => Promise<OutboxItem>;
  retryItem: (id: string) => Promise<void>;
  discardItem: (id: string) => Promise<void>;
  resolveConflictKeepMine: (item: OutboxItem) => Promise<void>;
  resolveConflictKeepServer: (item: OutboxItem) => Promise<void>;
}

const OfflineContext = createContext<OfflineContextType | undefined>(undefined);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const orgId = profile?.organization_id || null;

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCaching, setIsCaching] = useState(false);
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cacheCounts, setCacheCounts] = useState<Record<string, number>>({});

  const syncingRef = useRef(false);
  const initialSyncedOrgRef = useRef<string | null>(null);

  const reloadLocalMeta = useCallback(async (targetOrgId: string) => {
    const [items, lastSync, counts] = await Promise.all([
      outboxGetAll(targetOrgId),
      getLastSyncedAt(targetOrgId),
      cacheGetCounts(targetOrgId),
    ]);
    setOutboxItems(items);
    setLastSyncedAt(lastSync);
    setCacheCounts(counts);
  }, []);

  const refreshCache = useCallback(
    async (silent = false) => {
      if (!orgId) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!silent) toast.warning("Cannot refresh offline cache while disconnected.");
        return;
      }
      setIsCaching(true);
      try {
        const ts = await syncOrganizationCache(orgId);
        setLastSyncedAt(ts);
        const counts = await cacheGetCounts(orgId);
        setCacheCounts(counts);
        if (!silent) toast.success("Offline cache updated for this device.");
      } catch (err: any) {
        if (!silent) toast.error("Failed to refresh cache: " + (err?.message || "Unknown error"));
      } finally {
        setIsCaching(false);
      }
    },
    [orgId]
  );

  const syncNow = useCallback(async () => {
    if (!orgId || syncingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.warning("Still offline — changes remain safely queued.");
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const result = await processOutbox(orgId);
      await reloadLocalMeta(orgId);

      if (result.synced > 0) {
        queryClient.invalidateQueries();
        toast.success(`Synced ${result.synced} offline change${result.synced === 1 ? "" : "s"}.`);
      }
      if (result.conflicts > 0) {
        toast.warning(`${result.conflicts} sync conflict${result.conflicts === 1 ? "" : "s"} need review.`);
      }
      if (result.failed > 0) {
        toast.error(`${result.failed} change${result.failed === 1 ? "" : "s"} failed to sync.`);
      }

      // After pushing outbox, keep read snapshot fresh
      await refreshCache(true);
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [orgId, queryClient, reloadLocalMeta, refreshCache]);

  const clearCache = useCallback(async () => {
    if (!orgId) return;
    await clearOrgOfflineData(orgId);
    setOutboxItems([]);
    setLastSyncedAt(null);
    setCacheCounts({});
    toast.success("Offline cache cleared on this device.");
  }, [orgId]);

  const queueMutation = useCallback(
    async (params: Omit<EnqueueParams, "organization_id" | "user_id">) => {
      if (!orgId) {
        throw new Error("No active hospital organization");
      }
      const item = await enqueueOfflineMutation({
        ...params,
        organization_id: orgId,
        user_id: user?.id || null,
      });
      await reloadLocalMeta(orgId);
      return item;
    },
    [orgId, user?.id, reloadLocalMeta]
  );

  const retryItem = useCallback(
    async (id: string) => {
      if (!orgId) return;
      const items = await outboxGetAll(orgId);
      const target = items.find((i) => i.id === id);
      if (!target) return;
      await outboxPut({
        ...target,
        status: "pending",
        error: null,
        updated_at: new Date().toISOString(),
      });
      await reloadLocalMeta(orgId);
      if (navigator.onLine) {
        await syncNow();
      }
    },
    [orgId, reloadLocalMeta, syncNow]
  );

  const discardItem = useCallback(
    async (id: string) => {
      if (!orgId) return;
      await outboxDelete(id);
      await reloadLocalMeta(orgId);
      await refreshCache(true);
      queryClient.invalidateQueries();
      toast.success("Queued change discarded.");
    },
    [orgId, reloadLocalMeta, refreshCache, queryClient]
  );

  const resolveConflictKeepMine = useCallback(
    async (item: OutboxItem) => {
      if (!orgId) return;
      // Clear baseUpdatedAt so the retry applies user's version intentionally
      await outboxPut({
        ...item,
        status: "pending",
        error: null,
        server_snapshot: null,
        meta: { ...item.meta, baseUpdatedAt: null },
        updated_at: new Date().toISOString(),
      });
      await reloadLocalMeta(orgId);
      if (navigator.onLine) {
        await syncNow();
      }
    },
    [orgId, reloadLocalMeta, syncNow]
  );

  const resolveConflictKeepServer = useCallback(
    async (item: OutboxItem) => {
      await discardItem(item.id);
    },
    [discardItem]
  );

  // Listen to browser online/offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (orgId) {
        syncNow();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [orgId, syncNow]);

  // Load local metadata & perform initial background cache warm-up per org
  useEffect(() => {
    if (!orgId) {
      setOutboxItems([]);
      setLastSyncedAt(null);
      setCacheCounts({});
      initialSyncedOrgRef.current = null;
      return;
    }

    reloadLocalMeta(orgId);

    if (initialSyncedOrgRef.current !== orgId && typeof navigator !== "undefined" && navigator.onLine) {
      initialSyncedOrgRef.current = orgId;
      syncNow();
    }
  }, [orgId, reloadLocalMeta, syncNow]);

  // Periodic background retry every 2 minutes when online & items pending
  const pendingCount = outboxItems.filter((i) => i.status === "pending" || i.status === "syncing").length;
  const conflictCount = outboxItems.filter((i) => i.status === "conflict").length;
  const failedCount = outboxItems.filter((i) => i.status === "failed").length;

  useEffect(() => {
    if (!orgId || !isOnline || pendingCount === 0) return;
    const timer = window.setInterval(() => {
      syncNow();
    }, 120000);
    return () => window.clearInterval(timer);
  }, [orgId, isOnline, pendingCount, syncNow]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        isSyncing,
        isCaching,
        outboxItems,
        pendingCount,
        conflictCount,
        failedCount,
        lastSyncedAt,
        cacheCounts,
        syncNow,
        refreshCache,
        clearCache,
        queueMutation,
        retryItem,
        discardItem,
        resolveConflictKeepMine,
        resolveConflictKeepServer,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within an OfflineProvider");
  }
  return ctx;
}
