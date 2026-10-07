// useShiftData (ZC 014): shifts for the signed in user, with loading, error
// and refresh states and the actions that change them.
//   const { shifts, loading, loaded, error, refresh, create, update, remove, markPaid, setPaid } = useShiftData(userId);
// Loads on mount (and when the user changes). Every action resolves to
// { error } and reloads the list after a successful change.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabaseClient";
import { createShiftData } from "./shiftData";

export function useShiftData(userId) {
  const store = useMemo(() => createShiftData(supabase, userId), [userId]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    store.load();
  }, [store]);
  return {
    ...state,
    refresh: store.refresh,
    create: store.create,
    update: store.update,
    remove: store.remove,
    markPaid: store.markPaid,
    setPaid: store.setPaid,
  };
}
