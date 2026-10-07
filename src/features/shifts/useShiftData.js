// useShiftData (ZC 014): shifts for the signed in user, with loading, error
// and refresh states and the actions that change them.
//   const { shifts, loading, loaded, error, refresh, create, update, remove, markPaid, setPaid, pending } = useShiftData(userId);
// Loads on mount (and when the user changes). Every action resolves to
// { error } and reloads the list after a successful change.
//
// ZC 121: shifts created offline wait in `pending` ({ items, syncing,
// persistent, sync, keepBoth, discard }) and upload when the connection
// returns, when the app comes back to the foreground, and every minute while
// any are waiting.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabaseClient";
import * as service from "../../services/shiftService";
import { pendingStore } from "../../lib/offline/pendingShifts";
import { createShiftData } from "./shiftData";
import { createOfflineShifts } from "./offlineShifts";

const RETRY_MS = 60 * 1000;
const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

export function useShiftData(userId) {
  const { store, offline } = useMemo(() => {
    let data = null;
    const offline = createOfflineShifts({
      userId,
      storePromise: pendingStore(),
      api: service,
      supabase,
      refreshSaved: () => data.load(),
      getSaved: () => data.getSnapshot().shifts,
      isOnline: online,
    });
    data = createShiftData(supabase, userId, service, { offline, isOnline: online });
    return { store: data, offline };
  }, [userId]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const pending = useSyncExternalStore(offline.subscribe, offline.getSnapshot, offline.getSnapshot);

  useEffect(() => {
    store.load().then(() => offline.load()).then(() => offline.sync());
    const trySync = () => { offline.sync(); };
    const onVisible = () => { if (document.visibilityState === "visible") trySync(); };
    window.addEventListener("online", trySync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", trySync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [store, offline]);

  // Failed uploads retry on a timer while anything is waiting.
  const waiting = pending.items.some((i) => i.status === "pending");
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => offline.sync(), RETRY_MS);
    return () => clearInterval(t);
  }, [waiting, offline]);

  return {
    ...state,
    refresh: store.refresh,
    create: store.create,
    update: store.update,
    remove: store.remove,
    markPaid: store.markPaid,
    setPaid: store.setPaid,
    pending: { ...pending, sync: offline.sync, keepBoth: offline.keepBoth, discard: offline.discard },
  };
}
