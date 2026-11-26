import { readEnv } from "@/lib/env";

const ok = { EXPO_PUBLIC_SUPABASE_URL: "https://jsvpkkvlnixehpixkkhs.supabase.co", EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc" };

describe("public environment", () => {
  it("reads both values", () => {
    expect(readEnv(ok)).toEqual({ supabaseUrl: ok.EXPO_PUBLIC_SUPABASE_URL, supabasePublishableKey: "sb_publishable_abc" });
  });

  it("names every missing variable", () => {
    expect(() => readEnv({})).toThrow("Missing EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });

  it("rejects a URL that is not a Supabase project", () => {
    expect(() => readEnv({ ...ok, EXPO_PUBLIC_SUPABASE_URL: "http://localhost:54321" })).toThrow("must look like");
  });

  it("refuses secret and service role keys", () => {
    expect(() => readEnv({ ...ok, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_123" })).toThrow("never a secret");
    expect(() => readEnv({ ...ok, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "eyJ...service_role..." })).toThrow("never a secret");
  });
});
