// Jest setup. Tests never reach the real Supabase project: env values are
// placeholders and no test creates a network client.
process.env.EXPO_PUBLIC_SUPABASE_URL = "https://example-ref.supabase.co";
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
