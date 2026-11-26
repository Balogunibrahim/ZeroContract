// Public configuration from EXPO_PUBLIC_* variables (inlined at build time).
// Only public values belong here; the app never holds a service role key.

export type PublicEnv = { supabaseUrl: string; supabasePublishableKey: string };

export function readEnv(source: Record<string, string | undefined> = {
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
}): PublicEnv {
  const supabaseUrl = source.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const supabasePublishableKey = source.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const missing = [
    !supabaseUrl && "EXPO_PUBLIC_SUPABASE_URL",
    !supabasePublishableKey && "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`Missing ${missing.join(" and ")}. Copy mobile/.env.example to mobile/.env and fill it in.`);
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl)) {
    throw new Error("EXPO_PUBLIC_SUPABASE_URL must look like https://<project-ref>.supabase.co");
  }
  if (/^sb_secret_|service_role/i.test(supabasePublishableKey)) {
    throw new Error("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be the publishable key, never a secret or service role key.");
  }
  return { supabaseUrl, supabasePublishableKey };
}
