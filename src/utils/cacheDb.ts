import { CachedAssetRecord } from '../types/cinema';

const DB_NAME = 'lumina-cinema-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'mediaCache';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(watchdog);
      if (!db) dbPromise = null;
      resolve(db);
    };

    // Never let a locked or slow tablet IndexedDB transaction block drive mounting
    const watchdog = window.setTimeout(() => finish(null), 1800);

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'fingerprint' });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });

  return dbPromise;
}

export function buildAssetFingerprint(
  folderPath: string,
  name: string,
  sizeBytes: number,
  lastModified: number
): string {
  return `${folderPath}/${name}::${sizeBytes}::${lastModified}`;
}

export function buildPortableKey(name: string, sizeBytes: number): string {
  return `${name.trim().toLowerCase()}::${sizeBytes}`;
}

export function extractFileMetaFromFingerprint(
  fingerprint: string
): { fileName: string; sizeBytes: number; lastModified: number } | null {
  const parts = fingerprint.split('::');
  if (parts.length < 2) return null;
  const fullPath = parts[0];
  const fileName = fullPath.split('/').pop() || fullPath;
  const sizeBytes = Number(parts[1]);
  const lastModified = Number(parts[2] || 0);
  if (!fileName || !Number.isFinite(sizeBytes) || sizeBytes < 0) return null;
  return {
    fileName,
    sizeBytes,
    lastModified: Number.isFinite(lastModified) && lastModified >= 0 ? lastModified : 0,
  };
}

/**
 * Extracts a portable `name::sizeBytes` key from any stored fingerprint string
 * (`folderPath/name::sizeBytes::lastModified`) so previously cached clips match
 * even after unplugging/reconnecting an external SSD under a different mount path
 * or opening the drive on a different device (tablet <-> laptop).
 */
export function portableKeyFromRecord(record: CachedAssetRecord): string | null {
  if (record.portableKey) return record.portableKey;
  if (record.fileName && typeof record.sizeBytes === 'number') {
    return buildPortableKey(record.fileName, record.sizeBytes);
  }
  const meta = extractFileMetaFromFingerprint(record.fingerprint);
  if (!meta) return null;
  return buildPortableKey(meta.fileName, meta.sizeBytes);
}

export async function getCachedBatch(
  items: Array<{ fingerprint: string; name: string; sizeBytes: number }>
): Promise<Map<string, CachedAssetRecord>> {
  const result = new Map<string, CachedAssetRecord>();
  if (items.length === 0) return result;

  const db = await openCacheDb();
  if (!db) return result;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (map: Map<string, CachedAssetRecord>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(map);
    };
    const timer = window.setTimeout(() => finish(result), 1800);

    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getAllReq = store.getAll();

      getAllReq.onsuccess = () => {
        const allRecords = (getAllReq.result || []) as CachedAssetRecord[];
        const exactMap = new Map<string, CachedAssetRecord>();
        const portableMap = new Map<string, CachedAssetRecord>();
        const nameOnlyMap = new Map<string, CachedAssetRecord>();

        for (const rec of allRecords) {
          exactMap.set(rec.fingerprint, rec);
          const pKey = portableKeyFromRecord(rec);
          if (pKey) {
            const prev = portableMap.get(pKey);
            if (!prev || (!prev.aiMetadata && rec.aiMetadata) || rec.updatedAt > prev.updatedAt) {
              portableMap.set(pKey, rec);
            }
            const lowerName = pKey.split('::')[0];
            if (lowerName) {
              const prevByName = nameOnlyMap.get(lowerName);
              if (
                !prevByName ||
                (!prevByName.aiMetadata && rec.aiMetadata) ||
                rec.updatedAt > prevByName.updatedAt
              ) {
                nameOnlyMap.set(lowerName, rec);
              }
            }
          }
        }

        for (const item of items) {
          const exactHit = exactMap.get(item.fingerprint);
          if (exactHit) {
            result.set(item.fingerprint, exactHit);
            continue;
          }
          const portableHit = portableMap.get(buildPortableKey(item.name, item.sizeBytes));
          if (portableHit) {
            result.set(item.fingerprint, portableHit);
            continue;
          }
          const nameHit = nameOnlyMap.get(item.name.trim().toLowerCase());
          if (nameHit) {
            result.set(item.fingerprint, nameHit);
          }
        }

        finish(result);
      };

      getAllReq.onerror = () => finish(result);
    } catch {
      finish(result);
    }
  });
}

export async function getAllCachedRecords(): Promise<CachedAssetRecord[]> {
  const db = await openCacheDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []) as CachedAssetRecord[]);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function mergeCacheRecords(
  incoming: CachedAssetRecord,
  existing?: CachedAssetRecord
): CachedAssetRecord {
  const extractedMeta = extractFileMetaFromFingerprint(incoming.fingerprint);
  const fileName = incoming.fileName || existing?.fileName || extractedMeta?.fileName;
  const sizeBytes =
    typeof incoming.sizeBytes === 'number'
      ? incoming.sizeBytes
      : typeof existing?.sizeBytes === 'number'
      ? existing.sizeBytes
      : extractedMeta?.sizeBytes;
  const portableKey =
    incoming.portableKey ||
    existing?.portableKey ||
    (fileName && typeof sizeBytes === 'number' ? buildPortableKey(fileName, sizeBytes) : undefined);

  return {
    fingerprint: incoming.fingerprint,
    portableKey,
    fileName,
    sizeBytes,
    thumbnailUrl: incoming.thumbnailUrl || existing?.thumbnailUrl || '',
    duration: incoming.duration > 0 ? incoming.duration : existing?.duration || 0,
    width: incoming.width > 0 ? incoming.width : existing?.width || 0,
    height: incoming.height > 0 ? incoming.height : existing?.height || 0,
    aiMetadata: incoming.aiMetadata || existing?.aiMetadata,
    updatedAt: Math.max(incoming.updatedAt || Date.now(), existing?.updatedAt || 0),
  };
}

export async function saveCachedRecord(record: CachedAssetRecord): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(record.fingerprint);

      getReq.onsuccess = () => {
        const existing = getReq.result as CachedAssetRecord | undefined;
        store.put(mergeCacheRecords({ ...record, updatedAt: Date.now() }, existing));
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function bulkSaveCachedRecords(records: CachedAssetRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getAllReq = store.getAll();

      getAllReq.onsuccess = () => {
        const existingList = (getAllReq.result || []) as CachedAssetRecord[];
        const byFingerprint = new Map<string, CachedAssetRecord>();
        const byPortable = new Map<string, CachedAssetRecord>();

        for (const rec of existingList) {
          byFingerprint.set(rec.fingerprint, rec);
          const pKey = portableKeyFromRecord(rec);
          if (pKey) byPortable.set(pKey, rec);
        }

        for (const incoming of records) {
          const pKey = portableKeyFromRecord(incoming);
          const existing =
            byFingerprint.get(incoming.fingerprint) ||
            (pKey ? byPortable.get(pKey) : undefined);

          const targetKey = existing?.fingerprint || incoming.fingerprint;
          const merged = mergeCacheRecords({ ...incoming, fingerprint: targetKey }, existing);
          store.put(merged);
          byFingerprint.set(targetKey, merged);
          if (merged.portableKey) byPortable.set(merged.portableKey, merged);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCacheCount(): Promise<number> {
  const db = await openCacheDb();
  if (!db) return 0;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

export async function clearMediaCache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface PortableCacheBundle {
  schema: 'lumina-cache-v1';
  exportedAt: string;
  entries: CachedAssetRecord[];
}

export function exportCacheBundleJson(records: CachedAssetRecord[]): string {
  const sanitizedEntries = records.map((rec) => {
    const meta = extractFileMetaFromFingerprint(rec.fingerprint);
    const fileName = rec.fileName || meta?.fileName || 'clip';
    const sizeBytes =
      typeof rec.sizeBytes === 'number' ? rec.sizeBytes : meta?.sizeBytes || 0;
    return {
      fingerprint: rec.fingerprint,
      portableKey: rec.portableKey || buildPortableKey(fileName, sizeBytes),
      fileName,
      sizeBytes,
      thumbnailUrl: rec.thumbnailUrl || '',
      duration: rec.duration || 0,
      width: rec.width || 0,
      height: rec.height || 0,
      aiMetadata: rec.aiMetadata,
      updatedAt: rec.updatedAt || Date.now(),
    };
  });

  const bundle: PortableCacheBundle = {
    schema: 'lumina-cache-v1',
    exportedAt: new Date().toISOString(),
    entries: sanitizedEntries,
  };
  return JSON.stringify(bundle);
}

export function parseCacheBundleJson(rawText: string): CachedAssetRecord[] {
  const parsed = JSON.parse(rawText) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as PortableCacheBundle).entries)
    ? (parsed as PortableCacheBundle).entries
    : null;

  if (!list) {
    throw new Error('Invalid .lumina-cache.json file format.');
  }

  const valid: CachedAssetRecord[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<CachedAssetRecord>;
    if (typeof rec.fingerprint !== 'string' || !rec.fingerprint.trim()) continue;
    valid.push({
      fingerprint: rec.fingerprint,
      portableKey: typeof rec.portableKey === 'string' ? rec.portableKey : undefined,
      fileName: typeof rec.fileName === 'string' ? rec.fileName : undefined,
      sizeBytes: typeof rec.sizeBytes === 'number' ? rec.sizeBytes : undefined,
      thumbnailUrl: typeof rec.thumbnailUrl === 'string' ? rec.thumbnailUrl : '',
      duration: typeof rec.duration === 'number' ? rec.duration : 0,
      width: typeof rec.width === 'number' ? rec.width : 0,
      height: typeof rec.height === 'number' ? rec.height : 0,
      aiMetadata: rec.aiMetadata,
      updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
    });
  }

  return valid;
}
