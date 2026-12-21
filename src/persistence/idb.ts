/**
 * IndexedDB backend (spec §15.8).
 *
 * Mirrors the localStorage API surface (graph / progress / settings) with a
 * versioned object store and an explicit migration hook. All functions are
 * best-effort: if IndexedDB is unavailable (private mode, node tests) they
 * resolve to null/false so the synchronous localStorage layer remains the
 * source of truth.
 *
 * Schema versions:
 *   v1 — object stores: graphs, progress, settings
 */

const DB_NAME = 'fsm-architect';
const DB_VERSION = 1;

export type IdbStoreName = 'graphs' | 'progress' | 'settings' | 'traces';

const STORES: IdbStoreName[] = ['graphs', 'progress', 'settings', 'traces'];

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const store of STORES) {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store);
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T>(store: IdbStoreName, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet(store: IdbStoreName, key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function idbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

/**
 * One-time import of legacy localStorage keys into IndexedDB. Never
 * overwrites an existing IndexedDB record.
 */
export async function migrateFromLocalStorage(
  keys: { store: IdbStoreName; key: string; legacyKey: string }[],
): Promise<number> {
  if (!idbAvailable()) return 0;
  let moved = 0;
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k.legacyKey);
      if (!raw) continue;
      const existing = await idbGet(k.store, k.key);
      if (existing !== null) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (await idbSet(k.store, k.key, parsed)) moved += 1;
    } catch {
      /* skip corrupt entries */
    }
  }
  return moved;
}
