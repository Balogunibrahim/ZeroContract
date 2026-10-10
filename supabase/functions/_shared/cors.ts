// Audit S8: CORS for the Edge Functions the app calls from the browser.
// Web standard APIs only, so it runs in Deno and in vitest.
//
// CORS is not authentication. It only decides which websites' JavaScript may
// read a response. Every browser function still checks the user's token, and
// Zero+ and rate limits are still enforced on the server. Requests with no
// Origin (servers, curl) are unaffected.
//
// Server to server functions (stripe-webhook, send-reminders) send no CORS
// headers at all: no browser should call them.

export const DEFAULT_ALLOWED_ORIGINS = [
  "https://www.zerocontract.io",
  "https://zerocontract.io",
  "http://localhost:5173", // vite dev
  "http://localhost:4173", // vite preview
] as const;

// Vercel preview deployments of this project, e.g.
// https://zero-contract-git-<branch>-balooo.vercel.app
export const PREVIEW_ORIGIN = /^https:\/\/zero-contract(-[a-z0-9-]+)?-balooo\.vercel\.app$/;

export const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type";
export const ALLOW_METHODS = "POST, OPTIONS";

/** The allowlist: CORS_ALLOWED_ORIGINS (comma separated) replaces the defaults when set. */
export function allowedOrigins(env?: string | null): string[] {
  const list = (env || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return list.length ? list : [...DEFAULT_ALLOWED_ORIGINS];
}

export function isAllowedOrigin(origin: string | null, list: string[], previews = true): boolean {
  if (!origin) return false;
  return list.includes(origin) || (previews && PREVIEW_ORIGIN.test(origin));
}

/** Headers for a response to a request from `origin`. Never a wildcard. */
export function corsHeaders(origin: string | null, list: string[]): Record<string, string> {
  if (!isAllowedOrigin(origin, list)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin!,
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Allow-Methods": ALLOW_METHODS,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/**
 * Wrap a browser facing handler. Preflights from allowed origins get 204,
 * others 403. Other requests run as before and get CORS headers only for an
 * allowed origin, so a browser on another site can't read the reply.
 */
export function withCors(handler: (req: Request) => Response | Promise<Response>, list: string[]) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("Origin");
    const headers = corsHeaders(origin, list);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: isAllowedOrigin(origin, list) ? 204 : 403, headers });
    }
    const res = await handler(req);
    const merged = new Headers(res.headers);
    merged.delete("Access-Control-Allow-Origin"); // never pass a wildcard through
    for (const [k, v] of Object.entries(headers)) merged.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: merged });
  };
}
