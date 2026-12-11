import type { DocumentFormat, DocumentItem } from '../types/document';

const IDB_NAME = 'readmyfile_cache';
const IDB_VERSION = 1;
const IDB_STORE = 'documents';

const ZOOM_KEY = 'readmyfile:zoom';
const PAGE_MAP_KEY = 'readmyfile:last_pages';
const LAST_ACTIVE_DOC_KEY = 'readmyfile:last_active_doc_id';

interface StoredRecord {
  id: string;
  name: string;
  format: DocumentFormat;
  sizeBytes: number;
  addedAt: string;
  numPages?: number;
  buffer: ArrayBuffer;
  updatedAt: number;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function loadCachedDocuments(): Promise<DocumentItem[]> {
  const desktop = window.readMyFileDesktop;
  if (desktop?.cacheLoadAll) {
    try {
      const entries = await desktop.cacheLoadAll();
      return entries.map((entry) => {
        const buffer = entry.data.buffer.slice(
          entry.data.byteOffset,
          entry.data.byteOffset + entry.data.byteLength
        ) as ArrayBuffer;
        return {
          id: entry.id,
          name: entry.name,
          format: entry.format as DocumentFormat,
          sizeBytes: entry.sizeBytes,
          addedAt: entry.addedAt,
          numPages: entry.numPages,
          buffer,
        };
      });
    } catch {
      return [];
    }
  }

  try {
    const db = await openIdb();
    return await new Promise<DocumentItem[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredRecord[]) ?? [];
        rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        resolve(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            format: r.format,
            sizeBytes: r.sizeBytes,
            addedAt: r.addedAt,
            numPages: r.numPages,
            buffer: r.buffer,
          }))
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCachedDocument(item: DocumentItem): Promise<void> {
  const desktop = window.readMyFileDesktop;
  if (desktop?.cacheSave) {
    try {
      await desktop.cacheSave({
        id: item.id,
        name: item.name,
        format: item.format,
        sizeBytes: item.sizeBytes,
        addedAt: item.addedAt,
        numPages: item.numPages,
        data: new Uint8Array(item.buffer.slice(0)),
      });
      return;
    } catch {
      // ignore disk write failure
    }
  }

  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record: StoredRecord = {
        id: item.id,
        name: item.name,
        format: item.format,
        sizeBytes: item.sizeBytes,
        addedAt: item.addedAt,
        numPages: item.numPages,
        buffer: item.buffer.slice(0),
        updatedAt: Date.now(),
      };
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore IndexedDB failure
  }
}

export async function deleteCachedDocument(id: string): Promise<void> {
  const desktop = window.readMyFileDesktop;
  if (desktop?.cacheDelete) {
    try {
      await desktop.cacheDelete(id);
    } catch {
      // ignore
    }
  } else {
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      // ignore
    }
  }

  try {
    const mapRaw = localStorage.getItem(PAGE_MAP_KEY);
    if (mapRaw) {
      const map = JSON.parse(mapRaw) as Record<string, number>;
      delete map[id];
      localStorage.setItem(PAGE_MAP_KEY, JSON.stringify(map));
    }
    if (localStorage.getItem(LAST_ACTIVE_DOC_KEY) === id) {
      localStorage.removeItem(LAST_ACTIVE_DOC_KEY);
    }
  } catch {
    // ignore
  }
}

export async function clearCachedDocuments(): Promise<void> {
  const desktop = window.readMyFileDesktop;
  if (desktop?.cacheClear) {
    try {
      await desktop.cacheClear();
    } catch {
      // ignore
    }
  } else {
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      // ignore
    }
  }

  try {
    localStorage.removeItem(PAGE_MAP_KEY);
    localStorage.removeItem(LAST_ACTIVE_DOC_KEY);
  } catch {
    // ignore
  }
}

export function loadSavedZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_KEY);
    if (!raw) return 1.0;
    const val = parseFloat(raw);
    if (!Number.isNaN(val) && val >= 0.5 && val <= 2.5) return val;
  } catch {
    // ignore
  }
  return 1.0;
}

export function saveZoomPreference(zoom: number): void {
  try {
    localStorage.setItem(ZOOM_KEY, String(zoom));
  } catch {
    // ignore
  }
}

export function loadDocumentLastPage(docId: string): number {
  try {
    const raw = localStorage.getItem(PAGE_MAP_KEY);
    if (!raw) return 1;
    const map = JSON.parse(raw) as Record<string, number>;
    const page = map[docId];
    return typeof page === 'number' && page >= 1 ? page : 1;
  } catch {
    return 1;
  }
}

export function saveDocumentLastPage(docId: string, page: number): void {
  try {
    const raw = localStorage.getItem(PAGE_MAP_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[docId] = page;
    localStorage.setItem(PAGE_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadLastActiveDocId(): string | null {
  try {
    return localStorage.getItem(LAST_ACTIVE_DOC_KEY);
  } catch {
    return null;
  }
}

export function saveLastActiveDocId(docId: string | null): void {
  try {
    if (docId) {
      localStorage.setItem(LAST_ACTIVE_DOC_KEY, docId);
    } else {
      localStorage.removeItem(LAST_ACTIVE_DOC_KEY);
    }
  } catch {
    // ignore
  }
}
