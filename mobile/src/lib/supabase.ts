// The app's single Supabase client: same project, tables and RLS as the
// web app. The session lives in the device keychain/keystore.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, type AppStateStatus } from "react-native";
import { readEnv } from "./env";
import { secureStorage } from "./secureStorage";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const { supabaseUrl, supabasePublishableKey } = readEnv();
  client = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      storage: secureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false, // no browser URL on a phone
    },
  });
  // Refresh tokens only while the app is in the foreground.
  const onChange = (state: AppStateStatus) => {
    if (state === "active") client?.auth.startAutoRefresh();
    else client?.auth.stopAutoRefresh();
  };
  AppState.addEventListener("change", onChange);
  return client;
}
