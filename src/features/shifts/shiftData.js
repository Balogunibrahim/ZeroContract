// Shift data (ZC 014). A small store over the shift service: the user's
// shifts plus loading, error and refresh states, and the actions that change
// them. Plain JavaScript (tested without React); useShiftData() reads it.
// Components never see Supabase: they get shifts and call actions.
//
// State:
//   shifts        the user's shifts (kept while a refresh runs or fails)
//   loading       a load is in progress
//   loaded        at least one load has succeeded
//   error         message from the last failed load, or null
//   initialCount  number of shifts at the first successful load (null before)
import * as service from "../../services/shiftService";

export function createShiftData(supabase, userId, api = service) {
  let state = { shifts: [], loading: false, loaded: false, error: null, initialCount: null };
  const listeners = new Set();
  let seq = 0;

  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  /** Load (or reload) the shifts. Resolves to { error }. */
  const load = async () => {
    const mine = ++seq;
    set({ loading: true });
    const r = await api.listShifts(supabase);
    if (mine !== seq) return { error: r.error }; // a newer load has started; ignore this one
    if (r.error) {
      set({ loading: false, error: r.error });
      return { error: r.error };
    }
    set({
      shifts: r.shifts,
      loading: false,
      loaded: true,
      error: null,
      initialCount: state.initialCount === null ? r.shifts.length : state.initialCount,
    });
    return { error: null };
  };

  // Run a change; reload only when it went through.
  const change = async (run) => {
    const r = await run();
    if (r.error) return r;
    const reload = await load();
    return { ...r, refreshError: reload.error };
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    load,
    refresh: load,
    create: (form) => change(() => api.createShift(supabase, userId, form)),
    update: (id, form) => change(() => api.updateShift(supabase, userId, id, form)),
    remove: (id) => change(() => api.deleteShift(supabase, id)),
    markPaid: (ids) => (ids?.length ? change(() => api.markShiftsPaid(supabase, ids)) : Promise.resolve({ error: null })),
    setPaid: (id, paid) => change(() => api.setShiftPaid(supabase, id, paid)),
  };
}
