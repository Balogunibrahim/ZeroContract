// Offline shift creation (ZC 121). Plain JavaScript, tested without React.
//
// A shift created without a connection is kept in the pending store
// (IndexedDB, src/lib/offline/pendingShifts.js) and uploaded when the
// connection returns. Rules:
//   * Uploads go through the normal shift service as the signed in user, so
//     row level security applies exactly as for any other save.
//   * Each pending shift carries the uuid it is saved with. A retry after a
//     lost response fails as "already saved" (or finds the id in the list)
//     and is treated as done, so retries never create duplicates.
//   * Plain insert only: an existing shift is never overwritten.
//   * A pending shift that overlaps a saved one is not uploaded. It waits for
//     the user to choose: keep both, or discard the offline copy.
//   * One sync runs at a time.
//
// State: { items, syncing, ready, persistent }
import { findOverlap } from "../../lib/offline/overlap";

export function createOfflineShifts({ userId, storePromise, api, supabase, refreshSaved, getSaved, isOnline = () => true, now = () => new Date() }) {
  let state = { items: [], syncing: false, ready: false, persistent: true };
  const listeners = new Set();
  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  let current = null; // the running sync

  const store = async () => storePromise;
  const reread = async () => {
    const s = await store();
    set({ items: await s.list(userId), ready: true, persistent: s.persistent });
  };

  /** Keep a shift to upload later. */
  const queue = async (form, id) => {
    const s = await store();
    await s.put({ id, userId, form, createdAt: now().toISOString(), status: "pending", attempts: 0 });
    await reread();
  };

  const syncOnce = async () => {
    const s = await store();
    const items = await s.list(userId);
    if (!items.some((i) => i.status === "pending")) return { synced: 0, error: null };
    // Check against the latest saved shifts first; if they can't load, we're
    // still offline, so try again later.
    const loaded = await refreshSaved();
    if (loaded?.error) return { synced: 0, error: loaded.error };
    const saved = getSaved();
    let synced = 0;
    let error = null;
    for (const item of items) {
      if (item.status !== "pending") continue;
      if (saved.some((x) => x.id === item.id)) {
        await s.remove(item.id); // already uploaded earlier
        synced++;
        continue;
      }
      const clash = item.allowOverlap ? null : findOverlap({ id: item.id, ...item.form }, saved);
      if (clash) {
        await s.put({
          ...item,
          status: "conflict",
          conflictWith: { id: clash.id, date: clash.date, start: clash.start || null, end: clash.end || null, employer: clash.employer || null },
        });
        continue;
      }
      const r = await api.createShift(supabase, userId, item.form, item.id);
      if (!r.error || r.code === api.ALREADY_SAVED) {
        await s.remove(item.id);
        synced++;
        continue;
      }
      await s.put({ ...item, attempts: item.attempts + 1, lastError: r.error });
      error = r.error;
      if (api.isNetworkFailure(r)) break; // connection dropped: stop, keep the rest
    }
    if (synced) await refreshSaved();
    return { synced, error };
  };

  /** Upload what's waiting. Safe to call any time; concurrent calls share one run. */
  const sync = async () => {
    if (current) return current;
    if (!isOnline()) return { synced: 0, error: null };
    set({ syncing: true });
    current = syncOnce()
      .catch((e) => ({ synced: 0, error: e?.message || "Couldn't sync" }))
      .finally(async () => {
        current = null;
        await reread().catch(() => {});
        set({ syncing: false });
      });
    return current;
  };

  /** Conflict: upload it anyway, as a separate shift. */
  const keepBoth = async (id) => {
    const s = await store();
    const item = (await s.list(userId)).find((i) => i.id === id);
    if (!item) return;
    await s.put({ ...item, status: "pending", allowOverlap: true, conflictWith: null });
    await reread();
    return sync();
  };

  /** Conflict (or any pending shift): delete the offline copy. */
  const discard = async (id) => {
    const s = await store();
    await s.remove(id);
    await reread();
  };

  return {
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot: () => state,
    load: () => reread().catch(() => set({ ready: true })),
    queue,
    sync,
    keepBoth,
    discard,
  };
}
