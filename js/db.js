// IndexedDB-Schicht mit localStorage-Fallback (z. B. falls IndexedDB blockiert ist)

const DB_NAME = 'workout-pwa';
const DB_VERSION = 1;

export const STORE_DEFS = {
  plans: { keyPath: 'id' },
  sessions: { keyPath: 'id', indexes: [['status', 'status'], ['startedAt', 'startedAt']] },
  progress: { keyPath: 'key' },
  levelUps: { keyPath: 'id' },
  meta: { keyPath: 'key' },
};
export const STORE_NAMES = Object.keys(STORE_DEFS);

let idb = null;
let mode = 'idb'; // 'idb' | 'local'

const reqP = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const txDone = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error || new Error('Transaktion abgebrochen'));
});

function openIDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB nicht verfügbar'));
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return reject(e); }
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const [name, def] of Object.entries(STORE_DEFS)) {
        if (!d.objectStoreNames.contains(name)) {
          const os = d.createObjectStore(name, { keyPath: def.keyPath });
          (def.indexes || []).forEach(([n, k]) => os.createIndex(n, k));
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blockiert'));
    setTimeout(() => reject(new Error('IndexedDB Timeout')), 8000);
  });
}

/* ----- localStorage-Fallback ----- */
const LS = 'wpwa:';
const lsRead = (store) => { try { return JSON.parse(localStorage.getItem(LS + store) || '[]'); } catch { return []; } };
const lsWrite = (store, arr) => localStorage.setItem(LS + store, JSON.stringify(arr));

export async function init() {
  try {
    idb = await openIDB();
    idb.onversionchange = () => idb.close();
    mode = 'idb';
  } catch (e) {
    console.warn('IndexedDB nicht nutzbar, Fallback auf localStorage:', e);
    mode = 'local';
  }
  return mode;
}
export const getMode = () => mode;

export async function getAll(store) {
  if (mode === 'local') return lsRead(store);
  const tx = idb.transaction(store, 'readonly');
  return reqP(tx.objectStore(store).getAll());
}

export async function putMany(store, values) {
  if (!values.length) return;
  if (mode === 'local') {
    const kp = STORE_DEFS[store].keyPath;
    const m = new Map(lsRead(store).map((x) => [x[kp], x]));
    values.forEach((v) => m.set(v[kp], v));
    lsWrite(store, [...m.values()]);
    return;
  }
  const tx = idb.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  values.forEach((v) => os.put(v));
  await txDone(tx);
}
export const put = (store, value) => putMany(store, [value]);

export async function del(store, key) {
  if (mode === 'local') {
    const kp = STORE_DEFS[store].keyPath;
    lsWrite(store, lsRead(store).filter((x) => x[kp] !== key));
    return;
  }
  const tx = idb.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await txDone(tx);
}

/** Ersetzt den gesamten Inhalt atomar. data = { plans: [], sessions: [], ... } */
export async function replaceAll(data) {
  if (mode === 'local') {
    for (const n of STORE_NAMES) lsWrite(n, data[n] || []);
    return;
  }
  const tx = idb.transaction(STORE_NAMES, 'readwrite');
  for (const n of STORE_NAMES) {
    const os = tx.objectStore(n);
    os.clear();
    (data[n] || []).forEach((v) => os.put(v));
  }
  await txDone(tx);
}

/** Fordert dauerhaften Speicher an (schützt vor automatischer Bereinigung) */
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* ignorieren */ }
  return false;
}
