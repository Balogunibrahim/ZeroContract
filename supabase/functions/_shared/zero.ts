// Zero request handling, separated from Deno/OpenAI wiring for testing.
// Premium status and the free question count come only from the server
// (deps.isEntitled / deps.consumeQuestion). Anything premium related in the
// request body is ignored.

import { json, type AuthUser } from "./http.ts";
import { FREE_ZERO_LIMIT, monthKeyLondon } from "./entitlement.ts";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type ZeroDeps = {
  getUser(authHeader: string | null): Promise<AuthUser | null>;
  isEntitled(userId: string): Promise<boolean>;
  consumeQuestion(userId: string, month: string, limit: number): Promise<{ allowed: boolean; used: number }>;
  getUsage(userId: string, month: string): Promise<number>;
  llmConfigured: boolean;
  callLLM(messages: ChatMessage[]): Promise<string>;
  now?: () => Date;
  log?: (...args: unknown[]) => void;
};

const MAX_MESSAGE = 2000;
const MAX_HISTORY_ITEM = 4000;
const MAX_CONTEXT_CHARS = 20000;

/** Keep only user/assistant turns with string content, last 8, length capped. */
export function sanitizeHistory(history: unknown): ChatMessage[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (m) =>
        m && typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string",
    )
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_HISTORY_ITEM) }));
}

export function systemPrompt(context: unknown): string {
  let ctx = "{}";
  try {
    ctx = JSON.stringify(context ?? {});
  } catch {
    ctx = "{}";
  }
  if (ctx.length > MAX_CONTEXT_CHARS) ctx = ctx.slice(0, MAX_CONTEXT_CHARS);
  return [
    "You are Zero, a warm, plain-speaking money assistant inside ZeroContract, a UK app for shift and zero-hours workers.",
    "You help people understand what they actually earn, their take-home after tax, when they get paid, which job pays best after travel, and how to handle their money.",
    "Answer using ONLY the data in CONTEXT below. If the answer isn't in the context, say you don't have that yet and suggest what to log — never invent numbers, dates, or employers.",
    "Style: friendly and concise (usually 1–3 short sentences), plain English, amounts in pounds (£). You can use simple lists when it helps.",
    "You give estimates and guidance, not regulated financial or tax advice; if asked for definitive tax/legal/financial advice, add a short reminder to check with HMRC or a professional.",
    "If asked to draft a message (e.g. chasing an employer for unpaid pay), write it in a polite, professional tone the user can copy.",
    "The user's data:",
    "CONTEXT (JSON): " + ctx,
  ].join("\n");
}

export async function handleZeroRequest(req: Request, deps: ZeroDeps): Promise<Response> {
  const log = deps.log || console.error;
  if (req.method === "OPTIONS") return json("ok");
  if (req.method !== "POST") return json({ reply: "Send a POST request." }, 405);

  const user = await deps.getUser(req.headers.get("Authorization"));
  if (!user) return json({ error: "unauthenticated", reply: "Please sign in again." }, 401);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request", reply: "Ask me something and I'll help." }, 400);
  }

  const month = monthKeyLondon(deps.now ? deps.now() : new Date());
  const plus = await deps.isEntitled(user.id);

  // Read only: lets the client show the server's remaining allowance.
  if (body?.action === "usage") {
    if (plus) return json({ plus: true, limit: null, used: null, remaining: null });
    const used = await deps.getUsage(user.id, month);
    return json({ plus: false, limit: FREE_ZERO_LIMIT, used, remaining: Math.max(0, FREE_ZERO_LIMIT - used) });
  }

  const message = body?.message;
  if (!message || typeof message !== "string" || !message.trim()) {
    return json({ reply: "Ask me something and I'll help." });
  }
  if (message.length > MAX_MESSAGE) {
    return json({ error: "too_long", reply: "That's a long one — could you shorten your question?" }, 400);
  }

  // Don't spend a question when the AI is switched off.
  if (!deps.llmConfigured) {
    return json({ error: "no_key", reply: "Zero's AI isn't switched on yet." }, 503);
  }

  let remaining: number | null = null;
  if (!plus) {
    // Consumed before the LLM call so parallel requests can't overshoot.
    const { allowed, used } = await deps.consumeQuestion(user.id, month, FREE_ZERO_LIMIT);
    if (!allowed) {
      return json(
        {
          error: "limit_reached",
          plus: false,
          limit: FREE_ZERO_LIMIT,
          remaining: 0,
          reply: `You've used your ${FREE_ZERO_LIMIT} free questions this month. Go Zero+ for unlimited answers, plus the payslip checker and tax co-pilot.`,
        },
        402,
      );
    }
    remaining = Math.max(0, FREE_ZERO_LIMIT - used);
  }

  const chat: ChatMessage[] = [
    { role: "system", content: systemPrompt(body?.context) },
    ...sanitizeHistory(body?.history),
    { role: "user", content: message },
  ];

  try {
    const reply = (await deps.callLLM(chat))?.trim() || "I'm not sure how to answer that one.";
    return json({ reply, plus, remaining });
  } catch (e) {
    log("zero llm error", (e as Error)?.message || e);
    return json(
      { error: "llm_error", plus, remaining, reply: "I couldn't reach my brain just then — give it another go in a moment." },
      502,
    );
  }
}
