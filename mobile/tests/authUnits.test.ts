import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";
import { parseCallback } from "@/auth/links";
import { privacyPolicy } from "@/legal/privacyPolicy.generated";

describe("email link parsing", () => {
  it("reads a PKCE code and the flow", () => {
    expect(parseCallback({ flow: "recovery", code: "abc" })).toEqual({ kind: "code", code: "abc", flow: "recovery" });
  });
  it("reads errors from the URL fragment too", () => {
    const url = "zerocontract://auth-callback?flow=signup#error=access_denied&error_code=otp_expired&error_description=expired";
    expect(parseCallback({ flow: "signup" }, url)).toEqual({ kind: "error", flow: "signup", code: "otp_expired", description: "expired" });
  });
  it("ignores implicit flow tokens: only a one time code can sign in", () => {
    const url = "zerocontract://auth-callback#access_token=x&refresh_token=y&type=recovery";
    expect(parseCallback({}, url)).toEqual({ kind: "none", flow: "recovery" });
  });
});

describe("Supabase client", () => {
  it("uses PKCE, secure storage and no URL session detection", () => {
    jest.resetModules();
    const createClient = jest.fn(() => ({ auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() } }));
    jest.doMock("@supabase/supabase-js", () => ({ createClient }));
    jest.doMock("expo-secure-store", () => ({}));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/lib/supabase").getSupabase();
    const options = (createClient.mock.calls[0] as unknown[])[2] as { auth: Record<string, unknown> };
    expect(options.auth).toMatchObject({ flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(options.auth.storage).toBe(require("@/lib/secureStorage").secureStorage);
  });
});

describe("privacy policy", () => {
  it("is generated from the current web policy (run scripts/privacy-policy.mjs after changing it)", () => {
    const fresh = execFileSync(process.execPath, [join(__dirname, "../scripts/privacy-policy.mjs"), "--print"], { encoding: "utf8" });
    expect(readFileSync(join(__dirname, "../src/legal/privacyPolicy.generated.ts"), "utf8")).toBe(fresh);
  });

  it("has the web policy's sections, including the consent record", () => {
    expect(privacyPolicy.updated).toBe("October 2026");
    expect(privacyPolicy.sections.map((s) => s.title)).toContain("Your rights under UK GDPR");
    expect(JSON.stringify(privacyPolicy)).toContain("Consent record");
  });
});
