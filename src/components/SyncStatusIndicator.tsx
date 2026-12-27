import { formatDistanceToNow } from "date-fns";
import {
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  RotateCcw,
  CloudUpload,
} from "lucide-react";
import { useOffline } from "@/contexts/OfflineContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";

export function SyncStatusIndicator() {
  const {
    isOnline,
    isSyncing,
    isCaching,
    outboxItems,
    pendingCount,
    conflictCount,
    failedCount,
    lastSyncedAt,
    syncNow,
    refreshCache,
    retryItem,
    discardItem,
    resolveConflictKeepMine,
    resolveConflictKeepServer,
  } = useOffline();

  const totalIssues = conflictCount + failedCount;

  const getBadgeStyle = () => {
    if (!isOnline) {
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/25";
    }
    if (totalIssues > 0) {
      return "bg-destructive/15 text-destructive border-destructive/30 hover:bg-destructive/25";
    }
    if (isSyncing || pendingCount > 0) {
      return "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 hover:bg-blue-500/25";
    }
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25";
  };

  const getLabel = () => {
    if (!isOnline) {
      return pendingCount > 0 ? `Offline • ${pendingCount} queued` : "Offline";
    }
    if (isSyncing) return "Syncing...";
    if (conflictCount > 0) return `${conflictCount} conflict${conflictCount === 1 ? "" : "s"}`;
    if (failedCount > 0) return `${failedCount} failed`;
    if (pendingCount > 0) return `${pendingCount} pending`;
    return "Online";
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${getBadgeStyle()}`}
          title="Connection and offline sync status"
        >
          {!isOnline ? (
            <WifiOff className="h-3.5 w-3.5" />
          ) : isSyncing ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : totalIssues > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5" />
          ) : pendingCount > 0 ? (
            <CloudUpload className="h-3.5 w-3.5" />
          ) : (
            <Wifi className="h-3.5 w-3.5" />
          )}
          <span>{getLabel()}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="p-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Connected
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-amber-600" />
                  Offline Mode
                </>
              )}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {lastSyncedAt
                ? `Last cached ${formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true })}`
                : "Not cached on this device yet"}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!isOnline || isSyncing || isCaching}
              onClick={() => (pendingCount > 0 ? syncNow() : refreshCache(false))}
            >
              <RefreshCw className={`h-3 w-3 mr-1 ${isSyncing || isCaching ? "animate-spin" : ""}`} />
              Sync
            </Button>
          </div>
        </div>

        <Separator />

        {outboxItems.length === 0 ? (
          <div className="p-4 text-center">
            <p className="text-xs text-muted-foreground">
              {isOnline
                ? "All changes are synced with the server."
                : "Working from local cache. Any new patients, vitals, or notes will queue here safely."}
            </p>
          </div>
        ) : (
          <ScrollArea className="max-h-72">
            <div className="divide-y">
              {outboxItems.map((item) => (
                <div key={item.id} className="p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-foreground leading-snug">{item.label}</p>
                    <Badge
                      variant={
                        item.status === "conflict" || item.status === "failed"
                          ? "destructive"
                          : "secondary"
                      }
                      className="text-[10px] shrink-0 capitalize"
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
                  </p>
                  {item.error && (
                    <p className="text-[11px] text-destructive bg-destructive/5 rounded px-2 py-1">
                      {item.error}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {item.status === "conflict" && (
                      <>
                        <Button
                          size="sm"
                          variant="default"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => resolveConflictKeepMine(item)}
                        >
                          Keep Mine
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => resolveConflictKeepServer(item)}
                        >
                          Keep Server
                        </Button>
                      </>
                    )}
                    {item.status === "failed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => retryItem(item.id)}
                      >
                        <RotateCcw className="h-2.5 w-2.5 mr-1" />
                        Retry
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10px] text-destructive hover:text-destructive"
                      onClick={() => discardItem(item.id)}
                    >
                      <Trash2 className="h-2.5 w-2.5 mr-1" />
                      Discard
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
