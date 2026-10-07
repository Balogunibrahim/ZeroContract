// useAuth (ZC 013): the one place components get authentication state.
//   const { session, user, loading } = useAuth();
// Sign in and sign out actions live in src/services/authService.js.
import { useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabaseClient";
import { createAuthStore } from "./authStore";

const store = createAuthStore(supabase);

export function useAuth() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
