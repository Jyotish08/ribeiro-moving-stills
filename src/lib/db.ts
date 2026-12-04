/** Promise wrapper around IndexedDB ("kv" metadata + "media" blob store) with Web Locks. */

const DB_NAME = "voice-time-capsule";
const DB_VERSION = 2;
const STORE = "kv";
export const MEDIA_STORE = "media";
const STORAGE_LOCK_NAME = "ara-storage-lock";
const QUOTA_HEADROOM_BYTES = 2 * 1024 * 1024;

export interface MediaRecord {
  blob: Blob;
  mimeType: string;
  createdAt: number;
}

export class StorageQuotaError extends Error {
  constructor(message = "There isn't enough storage left in this browser. Try a smaller file or free up space.") {
    super(message);
    this.name = "QuotaExceededError";
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;
let localLockChain: Promise<void> = Promise.resolve();

export function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

/** Reset cached DB handle (used on versionchange/close and in tests). */
export function resetDbConnection(): void {
  if (dbPromise) {
    dbPromise
      .then((db) => {
        try {
          db.close();
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
    dbPromise = null;
  }
}

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (!isIndexedDBAvailable()) {
        reject(new Error("IndexedDB is not available in this browser."));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error("Could not open browser database."));
      req.onblocked = () => reject(new Error("The browser database is blocked by another tab."));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function run<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const req = fn(tx.objectStore(storeName));
        let result: T;
        req.onsuccess = () => {
          result = req.result;
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error("IndexedDB transaction failed."));
        tx.onabort = () => reject(tx.error ?? new Error("Write was aborted."));
      }),
  );
}

/**
 * Normalize any File or Blob subclass into a plain Blob to avoid WebKit/Safari
 * IndexedDB File serialization issues.
 */
export function normalizeToPlainBlob(blob: Blob, mimeType?: string): Blob {
  const type = mimeType || blob.type || "application/octet-stream";
  if (typeof File !== "undefined" && blob instanceof File) {
    return typeof blob.slice === "function" ? blob.slice(0, blob.size, type) : new Blob([blob], { type });
  }
  if (blob.constructor === Blob && blob.type === type) {
    return blob;
  }
  return typeof blob.slice === "function" ? blob.slice(0, blob.size, type) : new Blob([blob], { type });
}

/**
 * Cross-tab exclusive storage lock using Web Locks API, falling back to an
 * in-process promise chain when navigator.locks is unavailable.
 * NOTE: Web Locks are not re-entrant; never call withStorageLock inside itself.
 */
export function withStorageLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks && typeof locks.request === "function") {
    return locks.request(STORAGE_LOCK_NAME, () => fn());
  }
  const next = localLockChain.then(fn, fn);
  localLockChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/** Pre-check available browser storage quota before encoding or writing large media. */
export async function checkStorageQuota(requiredBytes: number): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return;
  let estimate: StorageEstimate;
  try {
    estimate = await navigator.storage.estimate();
  } catch {
    return;
  }
  if (typeof estimate.quota === "number" && typeof estimate.usage === "number") {
    const free = estimate.quota - estimate.usage;
    if (requiredBytes + QUOTA_HEADROOM_BYTES > free) {
      throw new StorageQuotaError(
        `Not enough storage left in this browser (${Math.max(0, Math.floor(free / (1024 * 1024)))} MB free, need ~${Math.ceil((requiredBytes + QUOTA_HEADROOM_BYTES) / (1024 * 1024))} MB).`,
      );
    }
  }
}

export function idbGet<T>(key: string): Promise<T | undefined> {
  return run<T | undefined>(STORE, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
}

export function idbSet(key: string, value: unknown): Promise<void> {
  return run(STORE, "readwrite", (s) => s.put(value, key)).then(() => undefined);
}

export function idbDelete(key: string): Promise<void> {
  return run(STORE, "readwrite", (s) => s.delete(key)).then(() => undefined);
}

export function idbPutMedia(hash: string, record: MediaRecord): Promise<void> {
  const normalized: MediaRecord = {
    blob: normalizeToPlainBlob(record.blob, record.mimeType),
    mimeType: record.mimeType,
    createdAt: record.createdAt,
  };
  return run(MEDIA_STORE, "readwrite", (s) => s.put(normalized, hash)).then(() => undefined);
}

export function idbGetMedia(hash: string): Promise<MediaRecord | undefined> {
  return run<MediaRecord | undefined>(MEDIA_STORE, "readonly", (s) => s.get(hash) as IDBRequest<MediaRecord | undefined>);
}

export function idbDeleteMedia(hash: string): Promise<void> {
  return run(MEDIA_STORE, "readwrite", (s) => s.delete(hash)).then(() => undefined);
}

export function idbDeleteMediaBatch(hashes: string[]): Promise<void> {
  if (hashes.length === 0) return Promise.resolve();
  return openDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readwrite");
        const store = tx.objectStore(MEDIA_STORE);
        for (const h of hashes) {
          store.delete(h);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Batch media delete failed."));
        tx.onabort = () => reject(tx.error ?? new Error("Batch media delete aborted."));
      }),
  );
}

export function idbListMediaRecords(): Promise<Array<{ hash: string; record: MediaRecord }>> {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readonly");
        const store = tx.objectStore(MEDIA_STORE);
        const items: Array<{ hash: string; record: MediaRecord }> = [];
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          if (typeof cursor.key === "string" && cursor.value) {
            items.push({ hash: cursor.key, record: cursor.value as MediaRecord });
          }
          cursor.continue();
        };
        tx.oncomplete = () => resolve(items);
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error("Could not list media records."));
        tx.onabort = () => reject(tx.error ?? new Error("List media records aborted."));
      }),
  );
}

/** Ask the browser not to evict our data under storage pressure (best effort). */
export function requestPersistentStorage() {
  try {
    navigator.storage?.persist?.().catch(() => {});
  } catch {
    /* not supported */
  }
}
