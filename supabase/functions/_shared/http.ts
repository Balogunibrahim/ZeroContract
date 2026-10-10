// Shared HTTP helpers for Edge Functions. Web standard APIs only, so these
// modules run in Deno (Supabase) and in Node (vitest) unchanged.

// CORS headers are added per request by withCors (./cors.ts) for browser
// facing functions only (audit S8); there is no wildcard.
export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export type AuthUser = { id: string; email?: string | null };
