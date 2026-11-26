// Session state for the whole app. The root layout reads it to decide which
// routes exist (Stack.Protected), so screens never navigate on sign in or
// sign out themselves and there is no redirect loop.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import { signOutThisDevice } from "./authApi";

type AuthState = {
  /** false until the saved session has been read from secure storage. */
  ready: boolean;
  session: Session | null;
  /** true after a password reset link: the user must choose a new password before using the app. */
  recovering: boolean;
  supabase: SupabaseClient;
  beginRecovery: () => void;
  endRecovery: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children, client }: { children: ReactNode; client?: SupabaseClient }) {
  const [supabase] = useState(() => client ?? getSupabase());
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    // INITIAL_SESSION arrives once the stored session has been read (and
    // refreshed if needed); later events follow sign in, refresh and sign out.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT") setRecovering(false);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "INITIAL_SESSION") setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  const signOut = useCallback(async () => {
    await signOutThisDevice(supabase);
    setRecovering(false);
  }, [supabase]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      recovering,
      supabase,
      beginRecovery: () => setRecovering(true),
      endRecovery: () => setRecovering(false),
      signOut,
    }),
    [ready, session, recovering, supabase, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
