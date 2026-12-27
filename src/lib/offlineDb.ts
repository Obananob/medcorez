// Zero-dependency, strongly-typed IndexedDB wrapper for MedCore offline mode.
// Stores:
//  - kv: org metadata, cached logo data URL, user profile snapshot, last sync timestamps
//  - records: org-scoped cached read records keyed by `${orgId}::${table}::${id}`
//  - outbox: queued offline mutations waiting to sync to Supabase

const DB_NAME = "medcore_offline_v1";
const DB_VERSION = 1;

export type SyncTable =
  | "patients"
  | "appointments"
  | "vitals"
  | "prescriptions"
  | "inventory"
  | "lab_requests"
  | "invoices"
  | "anc_enrollments"
  | "anc_visits"
  | "staff";

export type OutboxOperation = "insert" | "update" | "delete" | "upsert";
export type OutboxStatus = "pending" | "syncing" | "conflict" | "failed";

export interface OutboxItem {
  id: string;
  organization_id: string;
  user_id: string | null;
  table: SyncTable;
  operation: OutboxOperation;
  record_id: string;
  payload: Record<string, any>;
  label: string; // Human-readable summary shown in Sync Status popover
  status: OutboxStatus;
  created_at: string;
  updated_at: string;
  attempts: number;
  error?: string | null;
  server_snapshot?: Record<string, any> | null;
  meta?: {
    needsMrn?: boolean;
    baseUpdatedAt?: string | null;
  };
}

interface StoredRecord {
  key: string; // `${orgId}::${table}::${id}`
  organization_id: string;
  table: SyncTable;
  id: string;
  data: Record<string, any>;
  cached_at: string;
}

interface KVEntry {
  key: string;
  value: any;
  updated_at: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window && !!window.indexedDB;
}

function openDB(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains("kv")) {
          db.createObjectStore("kv", { keyPath: "key" });
        }

        if (!db.objectStoreNames.contains("records")) {
          const store = db.createObjectStore("records", { keyPath: "key" });
          store.createIndex("by_org_table", ["organization_id", "table"], { unique: false });
          store.createIndex("by_org", "organization_id", { unique: false });
        }

        if (!db.objectStoreNames.contains("outbox")) {
          const store = db.createObjectStore("outbox", { keyPath: "id" });
          store.createIndex("by_org", "organization_id", { unique: false });
          store.createIndex("by_status", "status", { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        console.warn("Offline IndexedDB unavailable:", request.error);
        resolve(null);
      };
    } catch (err) {
      console.warn("Offline IndexedDB init failed:", err);
      resolve(null);
    }
  });

  return dbPromise;
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return openDB().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = fn(store);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => {
            console.warn(`IndexedDB error in ${storeName}:`, req.error);
            resolve(null);
          };
        } catch (err) {
          console.warn(`IndexedDB tx error in ${storeName}:`, err);
          resolve(null);
        }
      })
  );
}

// ── KV helpers ────────────────────────────────────────────────────────────────

export async function kvSet(key: string, value: any): Promise<void> {
  const entry: KVEntry = { key, value, updated_at: new Date().toISOString() };
  await runTx("kv", "readwrite", (store) => store.put(entry));
}

export async function kvGet<T = any>(key: string): Promise<T | null> {
  const entry = await runTx<KVEntry>("kv", "readonly", (store) => store.get(key));
  return entry ? (entry.value as T) : null;
}

export async function kvDelete(key: string): Promise<void> {
  await runTx("kv", "readwrite", (store) => store.delete(key));
}

export async function kvClearByPrefix(prefix: string): Promise<void> {
  const db = await openDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (String(cursor.key).startsWith(prefix)) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ── Record cache helpers ──────────────────────────────────────────────────────

function makeRecordKey(orgId: string, table: SyncTable, id: string): string {
  return `${orgId}::${table}::${id}`;
}

export async function cacheReplaceTable(
  orgId: string,
  table: SyncTable,
  rows: Record<string, any>[]
): Promise<void> {
  const db = await openDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction("records", "readwrite");
      const store = tx.objectStore("records");
      const index = store.index("by_org_table");
      const range = IDBKeyRange.only([orgId, table]);
      const delReq = index.openKeyCursor(range);

      delReq.onsuccess = () => {
        const cursor = delReq.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          const now = new Date().toISOString();
          for (const row of rows) {
            if (!row?.id) continue;
            const entry: StoredRecord = {
              key: makeRecordKey(orgId, table, String(row.id)),
              organization_id: orgId,
              table,
              id: String(row.id),
              data: row,
              cached_at: now,
            };
            store.put(entry);
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function cacheUpsertRecord(
  orgId: string,
  table: SyncTable,
  row: Record<string, any>
): Promise<void> {
  if (!row?.id) return;
  const entry: StoredRecord = {
    key: makeRecordKey(orgId, table, String(row.id)),
    organization_id: orgId,
    table,
    id: String(row.id),
    data: row,
    cached_at: new Date().toISOString(),
  };
  await runTx("records", "readwrite", (store) => store.put(entry));
}

export async function cacheDeleteRecord(
  orgId: string,
  table: SyncTable,
  id: string
): Promise<void> {
  await runTx("records", "readwrite", (store) =>
    store.delete(makeRecordKey(orgId, table, id))
  );
}

export async function cacheGetTable<T = Record<string, any>>(
  orgId: string,
  table: SyncTable
): Promise<T[]> {
  const db = await openDB();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction("records", "readonly");
      const store = tx.objectStore("records");
      const index = store.index("by_org_table");
      const req = index.getAll(IDBKeyRange.only([orgId, table]));
      req.onsuccess = () => {
        const items = (req.result || []) as StoredRecord[];
        resolve(items.map((item) => item.data as T));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function cacheGetRecord<T = Record<string, any>>(
  orgId: string,
  table: SyncTable,
  id: string
): Promise<T | null> {
  const entry = await runTx<StoredRecord>("records", "readonly", (store) =>
    store.get(makeRecordKey(orgId, table, id))
  );
  return entry ? (entry.data as T) : null;
}

export async function cacheGetCounts(orgId: string): Promise<Record<string, number>> {
  const tables: SyncTable[] = [
    "patients",
    "appointments",
    "vitals",
    "inventory",
    "lab_requests",
    "invoices",
    "staff",
  ];
  const counts: Record<string, number> = {};
  await Promise.all(
    tables.map(async (table) => {
      const rows = await cacheGetTable(orgId, table);
      counts[table] = rows.length;
    })
  );
  return counts;
}

// ── Outbox helpers ────────────────────────────────────────────────────────────

export async function outboxPut(item: OutboxItem): Promise<void> {
  await runTx("outbox", "readwrite", (store) => store.put(item));
}

export async function outboxDelete(id: string): Promise<void> {
  await runTx("outbox", "readwrite", (store) => store.delete(id));
}

export async function outboxGetAll(orgId?: string): Promise<OutboxItem[]> {
  const db = await openDB();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction("outbox", "readonly");
      const store = tx.objectStore("outbox");
      const req = orgId
        ? store.index("by_org").getAll(IDBKeyRange.only(orgId))
        : store.getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as OutboxItem[];
        items.sort((a, b) => a.created_at.localeCompare(b.created_at));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// ── Clear helpers ─────────────────────────────────────────────────────────────

export async function clearOrgOfflineData(orgId?: string): Promise<void> {
  const db = await openDB();
  if (!db) return;

  if (!orgId) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(["kv", "records", "outbox"], "readwrite");
        tx.objectStore("kv").clear();
        tx.objectStore("records").clear();
        tx.objectStore("outbox").clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // Delete org-scoped records & outbox
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(["records", "outbox"], "readwrite");
      const recCursor = tx.objectStore("records").index("by_org").openKeyCursor(IDBKeyRange.only(orgId));
      recCursor.onsuccess = () => {
        const c = recCursor.result;
        if (c) {
          tx.objectStore("records").delete(c.primaryKey);
          c.continue();
        }
      };
      const outCursor = tx.objectStore("outbox").index("by_org").openKeyCursor(IDBKeyRange.only(orgId));
      outCursor.onsuccess = () => {
        const c = outCursor.result;
        if (c) {
          tx.objectStore("outbox").delete(c.primaryKey);
          c.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  await kvClearByPrefix(`org:${orgId}:`);
}
