// Zero request handling, separated from Deno/OpenAI wiring for testing.
// Premium status and the free question count come only from the server
// (deps.isEntitled / deps.consumeQuestion). Anything premium related in the
// request body is ignored.

import { json, type AuthUser } from "./http.ts";
import { FREE_ZERO_LIMIT, monthKeyLondon } from "./entitlement.ts";
import { systemPrompt, redactSensitive } from "./zeroPolicy.ts";
import { sanitizeZeroContext } from "./zeroContext.ts";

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

/**
 * Keep only user/assistant turns with string content, last 8, length capped.
 * Bank, card and ID numbers are removed from every turn (ZC 090).
 */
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
    .map((m) => ({ role: m.role, content: redactSensitive(m.content.slice(0, MAX_HISTORY_ITEM)).text }));
}

// The system prompt and redaction rules live in zeroPolicy.ts (ZC 090).
export { systemPrompt } from "./zeroPolicy.ts";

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

  // Sensitive details never reach the model (ZC 090).
  const clean = redactSensitive(message);
  const chat: ChatMessage[] = [
    // Only the typed context shape reaches the prompt (ZC 091).
    { role: "system", content: systemPrompt(sanitizeZeroContext(body?.context)) },
    ...sanitizeHistory(body?.history),
    { role: "user", content: clean.text },
  ];
  const redacted = clean.removed.length > 0;

  try {
    const reply = (await deps.callLLM(chat))?.trim() || "I'm not sure how to answer that one.";
    return json({ reply, plus, remaining, ...(redacted ? { redacted: true } : {}) });
  } catch (e) {
    log("zero llm error", (e as Error)?.message || e);
    return json(
      { error: "llm_error", plus, remaining, reply: "I couldn't reach my brain just then — give it another go in a moment." },
      502,
    );
  }
}
