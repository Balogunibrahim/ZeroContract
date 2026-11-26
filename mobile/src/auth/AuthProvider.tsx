import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Linking } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { router } from "expo-router";
import { getSupabase } from "@/lib/supabase";
import { signInWithEmail, signUpWithEmail, signupMetadata } from "@/shared";

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, firstName: string, taxRegion: "rest_of_uk" | "scotland" | "skip") => Promise<boolean>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function authError(error: unknown): never {
  throw error instanceof Error ? error : new Error("Something went wrong. Please try again.");
}

async function handleAuthUrl(url: string) {
  const hash = url.includes("#") ? url.split("#")[1] : "";
  const params = new URLSearchParams(hash || url.split("?")[1] || "");
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) {
    const { error } = await getSupabase().auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) authError(error);
    if (params.get("type") === "recovery") router.replace("/reset-password");
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabase();
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) console.warn("Unable to restore session", error.message);
      setSession(data.session);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });
    Linking.getInitialURL().then((url) => url && handleAuthUrl(url)).catch((error) => console.warn("Auth link error", error));
    const linkSubscription = Linking.addEventListener("url", ({ url }) => {
      handleAuthUrl(url).catch((error) => console.warn("Auth link error", error));
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      linkSubscription.remove();
      appState.remove();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    loading,
    async signIn(email, password) {
      const { error } = await signInWithEmail(getSupabase(), email.trim(), password);
      if (error) authError(error);
    },
    async signUp(email, password, firstName, taxRegion) {
      const details = { firstName: firstName.trim(), taxRegion, ...signupMetadata({ firstName: firstName.trim(), taxRegion }) };
      const { data, error } = await signUpWithEmail(getSupabase(), email.trim(), password, details);
      if (error) authError(error);
      return !data.session;
    },
    async signOut() {
      const { error } = await getSupabase().auth.signOut();
      if (error) authError(error);
    },
    async sendPasswordReset(email) {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: "zerocontract://reset-password" });
      if (error) authError(error);
    },
    async updatePassword(password) {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) authError(error);
    },
  }), [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
