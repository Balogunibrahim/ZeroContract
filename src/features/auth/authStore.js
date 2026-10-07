// Authentication state (ZC 013). One store holds the session for the whole
// app, kept up to date from Supabase's auth events: sign in, sign out, token
// refresh and user updates. Plain JavaScript so it can be tested without
// React; useAuth() reads it.
//
// State: { session, user, loading }. loading is true until the first
// answer from Supabase (the stored session, or the first auth event).

import { clearPendingShifts } from "../../lib/offline/pendingShifts";

const SETTLING_EVENTS = ["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"];

// `onSignedOut` runs on every sign out, however it happened (button, idle
// timer, another tab, an expired session). ZC 121: it clears shifts waiting
// to upload, so they never stay on a device after the user signs out.
export function createAuthStore(supabase, { onSignedOut = clearPendingShifts } = {}) {
  let state = { session: null, user: null, loading: true };
  const listeners = new Set();
  let unsubscribe = null;

  const set = (patch) => {
    const next = { ...state, ...patch };
    next.user = next.session?.user ?? null;
    if (next.session === state.session && next.loading === state.loading) return;
    state = next;
    listeners.forEach((l) => l());
  };

  const start = () => {
    if (unsubscribe) return;
    supabase.auth.getSession().then(
      ({ data }) => set({ session: data?.session ?? null, loading: false }),
      () => set({ loading: false }), // stored session unreadable: treat as signed out
    );
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Every event carries the current session, including token refreshes.
      if (event === "SIGNED_OUT") onSignedOut();
      set(SETTLING_EVENTS.includes(event) ? { session: session ?? null, loading: false } : { session: session ?? null });
    });
    unsubscribe = () => data?.subscription?.unsubscribe();
  };

  return {
    /** For useSyncExternalStore. Starts listening on first use. */
    subscribe(listener) {
      start();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
      };
    },
    getSnapshot: () => state,
  };
}
