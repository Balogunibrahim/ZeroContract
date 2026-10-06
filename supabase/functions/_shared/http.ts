// Shared HTTP helpers for Edge Functions. Web standard APIs only, so these
// modules run in Deno (Supabase) and in Node (vitest) unchanged.

export const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

export type AuthUser = { id: string; email?: string | null };
