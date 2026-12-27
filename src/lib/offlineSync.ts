import { supabase } from "@/integrations/supabase/client";
import {
  OutboxItem,
  OutboxOperation,
  SyncTable,
  cacheDeleteRecord,
  cacheGetRecord,
  cacheReplaceTable,
  cacheUpsertRecord,
  kvGet,
  kvSet,
  outboxDelete,
  outboxGetAll,
  outboxPut,
} from "./offlineDb";

export function isLikelyNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!error) return false;
  const msg = String((error as any)?.message || error).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("fetch failed") ||
    msg.includes("timeout")
  );
}

export function generateOfflineId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function generateTempMRN(): string {
  const short = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TMP-${new Date().getFullYear()}-${short}`;
}

export interface SyncResult {
  synced: number;
  conflicts: number;
  failed: number;
}

export async function cacheOrganizationLogoAsDataUrl(orgId: string, logoUrl: string): Promise<string | null> {
  try {
    const response = await fetch(logoUrl, { mode: "cors" });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : null;
        if (dataUrl) {
          await kvSet(`org:${orgId}:logo_data_url`, dataUrl);
        }
        resolve(dataUrl);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function getCachedLogoDataUrl(orgId: string): Promise<string | null> {
  return kvGet<string>(`org:${orgId}:logo_data_url`);
}

/**
 * Snapshot key organization tables into IndexedDB so staff can view patient records,
 * schedules, inventory, and lab queues cleanly while offline.
 */
export async function syncOrganizationCache(orgId: string): Promise<string> {
  const now = new Date().toISOString();

  // Pull pending outbox items so we don't overwrite optimistic local edits
  const pending = (await outboxGetAll(orgId)).filter((i) => i.status !== "failed");
  const pendingKeySet = new Set(pending.map((i) => `${i.table}::${i.record_id}`));

  const fetchAndStore = async (
    table: SyncTable,
    query: PromiseLike<{ data: any[] | null; error: any }>
  ) => {
    try {
      const { data, error } = await query;
      if (error || !data) return;

      // Preserve any locally modified rows waiting in the outbox
      const merged: Record<string, any>[] = [];
      for (const row of data) {
        if (row?.id && pendingKeySet.has(`${table}::${row.id}`)) {
          const localRow = await cacheGetRecord(orgId, table, String(row.id));
          if (localRow) {
            merged.push(localRow);
            continue;
          }
        }
        merged.push(row);
      }

      // Also keep offline-only inserted rows
      for (const item of pending) {
        if (item.table === table && item.operation === "insert") {
          const exists = merged.some((r) => String(r.id) === item.record_id);
          if (!exists) {
            const localRow = await cacheGetRecord(orgId, table, item.record_id);
            if (localRow) merged.unshift(localRow);
          }
        }
      }

      await cacheReplaceTable(orgId, table, merged);
    } catch (err) {
      console.warn(`Offline cache skipped ${table}:`, err);
    }
  };

  await Promise.all([
    fetchAndStore(
      "patients",
      supabase
        .from("patients")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(500)
    ),
    fetchAndStore(
      "appointments",
      supabase
        .from("appointments")
        .select(`
          *,
          patients (id, first_name, last_name, dob, gender, phone, allergies, medical_record_number),
          doctor:profiles!appointments_doctor_id_fkey (first_name, last_name),
          vitals (*)
        `)
        .eq("organization_id", orgId)
        .order("appointment_date", { ascending: false })
        .limit(300)
    ),
    fetchAndStore(
      "inventory",
      supabase
        .from("inventory")
        .select("*")
        .eq("organization_id", orgId)
        .order("item_name", { ascending: true })
        .limit(500)
    ),
    fetchAndStore(
      "lab_requests",
      supabase
        .from("lab_requests")
        .select(`
          *,
          patients:patient_id (first_name, last_name, medical_record_number),
          requesting_doctor:requesting_doctor_id (first_name, last_name)
        `)
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(200)
    ),
    fetchAndStore(
      "staff",
      supabase
        .from("staff")
        .select("id, first_name, last_name, role, email, phone, user_id, is_active, organization_id, avatar_url")
        .eq("organization_id", orgId)
    ),
  ]);

  await kvSet(`org:${orgId}:last_synced_at`, now);
  return now;
}

export async function getLastSyncedAt(orgId: string): Promise<string | null> {
  return kvGet<string>(`org:${orgId}:last_synced_at`);
}

export interface EnqueueParams {
  organization_id: string;
  user_id: string | null;
  table: SyncTable;
  operation: OutboxOperation;
  record_id: string;
  payload: Record<string, any>;
  label: string;
  optimisticRow?: Record<string, any>;
  meta?: OutboxItem["meta"];
}

export async function enqueueOfflineMutation(params: EnqueueParams): Promise<OutboxItem> {
  const now = new Date().toISOString();
  const item: OutboxItem = {
    id: generateOfflineId(),
    organization_id: params.organization_id,
    user_id: params.user_id,
    table: params.table,
    operation: params.operation,
    record_id: params.record_id,
    payload: params.payload,
    label: params.label,
    status: "pending",
    created_at: now,
    updated_at: now,
    attempts: 0,
    error: null,
    server_snapshot: null,
    meta: params.meta,
  };

  await outboxPut(item);

  // Reflect optimistically in local IndexedDB cache
  if (params.operation === "delete") {
    await cacheDeleteRecord(params.organization_id, params.table, params.record_id);
  } else if (params.operation === "update") {
    const existing = (await cacheGetRecord(params.organization_id, params.table, params.record_id)) || {
      id: params.record_id,
    };
    await cacheUpsertRecord(params.organization_id, params.table, {
      ...existing,
      ...(params.optimisticRow || params.payload),
      _offlinePending: true,
    });
  } else {
    await cacheUpsertRecord(params.organization_id, params.table, {
      ...(params.optimisticRow || params.payload),
      id: params.record_id,
      _offlinePending: true,
    });
  }

  return item;
}

/**
 * Replay queued offline mutations sequentially against Supabase.
 * Never silently overwrites conflicting clinical records — flags them for manual review.
 */
export async function processOutbox(orgId: string): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, conflicts: 0, failed: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return result;

  const items = await outboxGetAll(orgId);
  const queue = items.filter((i) => i.status === "pending");

  for (const item of queue) {
    const syncingItem: OutboxItem = {
      ...item,
      status: "syncing",
      attempts: item.attempts + 1,
      updated_at: new Date().toISOString(),
    };
    await outboxPut(syncingItem);

    try {
      const payloadToSend = { ...item.payload };

      if (item.operation === "insert" || item.operation === "upsert") {
        // Assign an official sequential MRN when syncing offline-created patients
        if (item.table === "patients" && item.meta?.needsMrn) {
          const { data: mrnData, error: mrnError } = await (supabase.rpc as any)("generate_mrn", {
            org_id: item.organization_id,
          });
          if (mrnError) throw mrnError;
          if (mrnData) {
            payloadToSend.medical_record_number = mrnData;
          }
        }

        const tableRef = supabase.from(item.table as any) as any;
        const { data, error } =
          item.operation === "upsert"
            ? await tableRef.upsert({ ...payloadToSend, id: item.record_id }).select().maybeSingle()
            : await tableRef.insert({ ...payloadToSend, id: item.record_id }).select().maybeSingle();

        if (error) {
          // Idempotent duplicate key (already synced on an earlier flaky retry)
          if (error.code === "23505") {
            await outboxDelete(item.id);
            result.synced++;
            continue;
          }
          throw error;
        }

        await outboxDelete(item.id);
        if (data) {
          await cacheUpsertRecord(orgId, item.table, data);
        }
        result.synced++;
      } else if (item.operation === "update") {
        // Optional conflict check for clinical records with updated_at
        if (item.meta?.baseUpdatedAt) {
          const { data: serverRow } = await (supabase.from(item.table as any) as any)
            .select("*")
            .eq("id", item.record_id)
            .maybeSingle();

          if (
            serverRow &&
            serverRow.updated_at &&
            new Date(serverRow.updated_at).getTime() >
              new Date(item.meta.baseUpdatedAt).getTime()
          ) {
            await outboxPut({
              ...syncingItem,
              status: "conflict",
              server_snapshot: serverRow,
              error: "This record was modified on another device while you were offline.",
              updated_at: new Date().toISOString(),
            });
            result.conflicts++;
            continue;
          }
        }

        const { data, error } = await (supabase.from(item.table as any) as any)
          .update(payloadToSend)
          .eq("id", item.record_id)
          .select()
          .maybeSingle();

        if (error) throw error;

        await outboxDelete(item.id);
        if (data) {
          await cacheUpsertRecord(orgId, item.table, data);
        }
        result.synced++;
      } else if (item.operation === "delete") {
        const { error } = await (supabase.from(item.table as any) as any)
          .delete()
          .eq("id", item.record_id);

        if (error) throw error;
        await outboxDelete(item.id);
        await cacheDeleteRecord(orgId, item.table, item.record_id);
        result.synced++;
      }
    } catch (error: any) {
      if (isLikelyNetworkError(error)) {
        // Put back as pending and stop processing until connection stabilizes
        await outboxPut({
          ...syncingItem,
          status: "pending",
          error: "Waiting for stable connection",
          updated_at: new Date().toISOString(),
        });
        break;
      }

      await outboxPut({
        ...syncingItem,
        status: "failed",
        error: error?.message || "Sync failed",
        updated_at: new Date().toISOString(),
      });
      result.failed++;
    }
  }

  return result;
}
