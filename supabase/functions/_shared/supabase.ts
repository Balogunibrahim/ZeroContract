// Deno-only wiring shared by the Edge Functions (URL imports, env secrets).
// Not imported by tests; the logic lives in the sibling modules.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { isEntitledStatus } from "./entitlement.ts";
import type { AuthUser } from "./http.ts";
import type { ChatMessage } from "./zero.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

/** Service role client. Server only; bypasses RLS. */
export const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Resolve the signed-in user from the request's bearer token. */
export async function getUser(authHeader: string | null): Promise<AuthUser | null> {
  if (!authHeader) return null;
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email };
}

/** Zero+ from public.subscriptions only. Never from profiles.settings. */
export async function isEntitled(userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("subscriptions")
    .select("status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return isEntitledStatus(data?.status);
}

export async function getStripeCustomerId(userId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.stripe_customer_id || null;
}

export async function consumeQuestion(userId: string, month: string, limit: number) {
  const { data, error } = await admin.rpc("consume_zero_question", {
    p_user: userId,
    p_month: month,
    p_limit: limit,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: !!row?.allowed, used: Number(row?.used ?? limit) };
}

export async function getUsage(userId: string, month: string): Promise<number> {
  const { data, error } = await admin
    .from("zero_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("month", month)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.count ?? 0);
}

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
const MODEL = Deno.env.get("ZERO_MODEL") || "gpt-4o-mini";
export const llmConfigured = !!OPENAI_API_KEY;

export async function openaiChat(
  messages: ChatMessage[],
  opts: { temperature: number; max_tokens: number; jsonMode?: boolean },
): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: opts.temperature,
      max_tokens: opts.max_tokens,
      ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  if (!res.ok) {
    // Logged server side only; never returned to the client.
    throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 500)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}
