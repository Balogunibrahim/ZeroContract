// Pending shifts (ZC 121): shifts created offline, kept in IndexedDB on this
// device until they upload. Only the shift form's own fields are stored (the
// same fields the shifts table holds); nothing else from the app is written
// here. Cleared when the user signs out.
//
// Item: { id, userId, form, createdAt, status, attempts, lastError, allowOverlap, conflictWith }
//   id         client generated uuid; also the id the shift is saved with,
//              so a retried upload can never create a second copy
//   status     "pending" (waiting to upload) or "conflict" (needs the user)

export const DB_NAME = "zc-offline";
export const STORE = "pendingShifts";
const VERSION = 1;

/** The shift fields that may be stored offline. Everything else is dropped. */
export const SHIFT_FIELDS = ["date", "start", "end", "rate", "payday", "paid", "notes", "travelCost", "workAddress", "distanceKm", "employer", "travelMode"];

export function pickShiftFields(form) {
  const out = {};
  for (const k of SHIFT_FIELDS) if (form?.[k] !== undefined) out[k] = form[k];
  return out;
}

/** Only these item keys are written, so nothing unexpected reaches storage. */
function clean(item) {
  return {
    id: String(item.id),
    userId: String(item.userId),
    form: pickShiftFields(item.form),
    createdAt: item.createdAt,
    status: item.status === "conflict" ? "conflict" : "pending",
    attempts: Number(item.attempts) || 0,
    lastError: item.lastError || null,
    allowOverlap: !!item.allowOverlap,
    conflictWith: item.conflictWith || null,
  };
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const txDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

function openDb(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" }).createIndex("userId", "userId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
}

/** IndexedDB backed store. Rejects if IndexedDB can't be opened. */
export async function openIndexedDbStore(idb = globalThis.indexedDB) {
  if (!idb) throw new Error("IndexedDB is not available");
  const db = await openDb(idb);
  const run = async (mode, fn) => {
    const tx = db.transaction(STORE, mode);
    const result = await fn(tx.objectStore(STORE));
    await txDone(tx);
    return result;
  };
  return {
    persistent: true,
    list: (userId) => run("readonly", (s) => done(s.index("userId").getAll(String(userId)))).then((items) => items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
    put: (item) => run("readwrite", (s) => done(s.put(clean(item)))),
    remove: (id) => run("readwrite", (s) => done(s.delete(String(id)))),
    clearAll: () => run("readwrite", (s) => done(s.clear())),
    close: () => db.close(),
  };
}

/** Fallback when IndexedDB is unavailable (some private modes): this session only. */
export function memoryStore() {
  const items = new Map();
  return {
    persistent: false,
    list: async (userId) => [...items.values()].filter((i) => i.userId === String(userId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    put: async (item) => { const c = clean(item); items.set(c.id, c); },
    remove: async (id) => { items.delete(String(id)); },
    clearAll: async () => { items.clear(); },
    close: () => {},
  };
}

let shared = null;
/** The store for this device: IndexedDB, or memory if that can't open. */
export function pendingStore() {
  if (!shared) shared = openIndexedDbStore().catch(() => memoryStore());
  return shared;
}

/**
 * Remove every pending shift on this device (sign out). Works even if the
 * store was never opened this session. Resolves; never throws.
 */
export async function clearPendingShifts(idb = globalThis.indexedDB) {
  try {
    if (shared) await (await shared).clearAll();
    else if (idb) {
      const store = await openIndexedDbStore(idb);
      await store.clearAll();
      store.close();
    }
  } catch { /* nothing stored, or storage blocked: nothing to clear */ }
}

/** For tests: forget the shared store. */
export function resetPendingStoreForTests() { shared = null; }
