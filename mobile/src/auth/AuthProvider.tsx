import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Linking } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { router } from "expo-router";
import { getSupabase } from "@/lib/supabase";
import { signInWithEmail, signUpWithEmail } from "@/shared";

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

async function handleAuthUrl(url: string) {
  const fragment = url.includes("#") ? url.split("#")[1] : "";
  const query = url.includes("?") ? url.split("?")[1].split("#")[0] : "";
  const params = new URLSearchParams(fragment || query);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  if (accessToken && refreshToken) {
    const { error } = await getSupabase().auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) throw error;
    if (type === "recovery") router.replace("/(auth)/reset-password");
    return;
  }
  if (tokenHash && (type === "signup" || type === "recovery" || type === "email")) {
    const { error } = await getSupabase().auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) throw error;
    if (type === "recovery") router.replace("/(auth)/reset-password");
    else router.replace("/(auth)/sign-in");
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
    session, loading,
    async signIn(email, password) {
      const { error } = await signInWithEmail(getSupabase(), email.trim(), password);
      if (error) throw error;
    },
    async signUp(email, password, firstName, taxRegion) {
      const { data, error } = await signUpWithEmail(getSupabase(), email.trim(), password, { firstName: firstName.trim(), taxRegion });
      if (error) throw error;
      return !data.session;
    },
    async signOut() {
      const { error } = await getSupabase().auth.signOut({ scope: "local" });
      if (error) throw error;
    },
    async sendPasswordReset(email) {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: "zerocontract://reset-password" });
      if (error) throw error;
    },
    async updatePassword(password) {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) throw error;
    },
  }), [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
