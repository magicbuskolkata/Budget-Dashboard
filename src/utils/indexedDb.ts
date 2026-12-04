import type { DriveFileMeta, StoredDatasetPayload } from '../types/budget';

const DB_NAME = 'MagicBusFinancialDB';
const DB_VERSION = 2;
const DB_STORE = 'dashboard_store';
const DB_KEY = 'raw_records';
const DRIVE_FILE_CACHE_STORE = 'drive_file_cache';

let dbOpenPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbOpenPromise) return dbOpenPromise;
  dbOpenPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
      if (!db.objectStoreNames.contains(DRIVE_FILE_CACHE_STORE)) {
        db.createObjectStore(DRIVE_FILE_CACHE_STORE, { keyPath: 'cacheKey' });
      }
    };
    request.onsuccess = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      db.onversionchange = () => {
        db.close();
        dbOpenPromise = null;
      };
      resolve(db);
    };
    request.onerror = (event) => {
      dbOpenPromise = null;
      reject((event.target as IDBOpenDBRequest).error);
    };
  });
  return dbOpenPromise;
}

export function makeDriveFileCacheKey(meta: DriveFileMeta): string {
  return [meta.id || '', meta.modifiedTime || '', meta.size || '', meta.md5Checksum || ''].join('|');
}

export async function getCachedDriveFile(
  meta: DriveFileMeta,
): Promise<{ buffer: ArrayBuffer; name: string; mimeType: string } | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DRIVE_FILE_CACHE_STORE, 'readonly');
      const req = tx.objectStore(DRIVE_FILE_CACHE_STORE).get(makeDriveFileCacheKey(meta));
      req.onsuccess = () => resolve((req.result as { buffer: ArrayBuffer; name: string; mimeType: string }) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function cacheDriveFile(meta: DriveFileMeta, buffer: ArrayBuffer): Promise<boolean> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRIVE_FILE_CACHE_STORE, 'readwrite');
      tx.objectStore(DRIVE_FILE_CACHE_STORE).put({
        cacheKey: makeDriveFileCacheKey(meta),
        id: meta.id,
        name: meta.name,
        mimeType: meta.mimeType || '',
        buffer,
        cachedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Cache write aborted'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function pruneCachedDriveFiles(validCacheKeys: string[]): Promise<void> {
  try {
    const validSet = new Set(validCacheKeys);
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DRIVE_FILE_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(DRIVE_FILE_CACHE_STORE);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        const key = String(cursor.key || '');
        if (!validSet.has(key)) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cache cleanup failures
  }
}

export async function saveDatasetToIDB(payload: StoredDatasetPayload): Promise<boolean> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(payload, DB_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function loadDatasetFromIDB(): Promise<StoredDatasetPayload | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(DB_KEY);
      req.onsuccess = () => resolve((req.result as StoredDatasetPayload) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearDatasetFromIDB(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete(DB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup failure
  }
}
