// IndexedDB storage: keeps your PDF library on the device (works offline).
// PDFs are stored as Blobs, so even very large files never have to sit in memory.
const DB = 'folio';
const VER = 2;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
      if (!d.objectStoreNames.contains('cache')) d.createObjectStore('cache'); // extracted text, summaries
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function run(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage transaction aborted (device storage may be full)'));
  });
}

export async function listDocs() {
  const all = (await run('meta', 'readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => (b.opened || 0) - (a.opened || 0));
}
export async function saveDoc(meta, blob) {
  await run('files', 'readwrite', (s) => s.put(blob, meta.id));
  await run('meta', 'readwrite', (s) => s.put(meta));
}
export const updateMeta = (meta) => run('meta', 'readwrite', (s) => s.put(meta));
export const getFile = (id) => run('files', 'readonly', (s) => s.get(id));
export const getCache = (key) => run('cache', 'readonly', (s) => s.get(key));
export const setCache = (key, value) => run('cache', 'readwrite', (s) => s.put(value, key)).catch(() => {});
export async function deleteDoc(id) {
  await run('files', 'readwrite', (s) => s.delete(id));
  await run('meta', 'readwrite', (s) => s.delete(id));
  await run('cache', 'readwrite', (s) => { s.delete(`${id}:text`); s.delete(`${id}:synth`); });
}
export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

// Storage helpers
export async function storageInfo() {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e) return null;
    return { used: e.usage || 0, quota: e.quota || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) };
  } catch { return null; }
}
export async function askPersistentStorage() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* ignore */ }
}
export const fmtBytes = (b) =>
  b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
