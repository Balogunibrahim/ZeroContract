// Email links (confirmation and password reset) open the app at
// /auth-callback (decision D3). Supabase sends them through its /verify
// endpoint, which then redirects here with ?code=... (PKCE) or, when the
// link is expired or used, with error details in the query or fragment.
import * as Linking from "expo-linking";

export type AuthFlow = "signup" | "recovery";

/**
 * The redirect URL for an email link: zerocontract://auth-callback?flow=...
 * in builds (exp://.../--/auth-callback in Expo Go). Supabase only redirects
 * to URLs on its allow list (Auth, URL Configuration).
 */
export function callbackUrl(flow: AuthFlow): string {
  // Supabase adds &code=... to this URL and keeps the flow parameter.
  return `${Linking.createURL("auth-callback")}?flow=${flow}`;
}

export type CallbackResult =
  | { kind: "code"; code: string; flow: AuthFlow }
  | { kind: "error"; flow: AuthFlow; code: string; description: string }
  | { kind: "none"; flow: AuthFlow };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads the callback from route params, plus the URL fragment where Supabase may put errors. */
export function parseCallback(params: Params, url?: string | null): CallbackResult {
  const fragment = new URLSearchParams(url?.includes("#") ? url.slice(url.indexOf("#") + 1) : "");
  const get = (key: string) => first(params[key]) || fragment.get(key) || "";
  const flow: AuthFlow = get("flow") === "recovery" || get("type") === "recovery" ? "recovery" : "signup";
  const error = get("error") || get("error_code");
  if (error) return { kind: "error", flow, code: get("error_code") || error, description: get("error_description") };
  const code = get("code");
  if (code) return { kind: "code", code, flow };
  return { kind: "none", flow };
}
