"use client";

export type MobileOutboxKind = "research-evidence" | "blueprint-action";

export type MobileOutboxRecord = {
  id: string;
  kind: MobileOutboxKind;
  createdAt: string;
  businessId: string;
  payload: Record<string, string>;
  attachment?: {
    blob: Blob;
    fileName: string;
    contentType: string;
  } | null;
};

const DB_NAME = "growth-os-mobile";
const DB_VERSION = 1;
const STORE = "outbox";

function dbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Mobile outbox could not open."));
  });
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void): Promise<T> {
  const db = await dbOpen();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      run(store, resolve, reject);
      tx.onerror = () => reject(tx.error || new Error("Mobile outbox transaction failed."));
    });
  } finally {
    db.close();
  }
}

export async function queueMobileOutbox(input: Omit<MobileOutboxRecord, "id" | "createdAt">) {
  const record: MobileOutboxRecord = {
    ...input,
    id: `mobq_${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  await transact<void>("readwrite", (store, resolve, reject) => {
    const request = store.put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  return record;
}

export async function listMobileOutbox(): Promise<MobileOutboxRecord[]> {
  return transact<MobileOutboxRecord[]>("readonly", (store, resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve((request.result as MobileOutboxRecord[]).sort((a,b) => a.createdAt.localeCompare(b.createdAt)));
    request.onerror = () => reject(request.error);
  });
}

export async function removeMobileOutbox(id: string) {
  await transact<void>("readwrite", (store, resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export function networkLikelyUnavailable(error: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const message = error instanceof Error ? error.message : String(error || "");
  return /failed to fetch|networkerror|network request failed|load failed|offline/i.test(message);
}
