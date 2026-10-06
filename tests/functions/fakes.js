// In-memory stand-ins for the server side stores, applying the same rules as
// the database (entitlement from subscriptions; atomic capped counter).
import { isEntitledStatus } from "../../supabase/functions/_shared/entitlement.ts";

export function createServer() {
  const subscriptions = new Map(); // userId -> row
  const settings = new Map(); // userId -> profiles.settings
  const usage = new Map(); // `${uid}:${month}` -> count
  const llmCalls = [];
  const tokens = new Map(); // bearer token -> user id

  const store = {
    async findUserIdByCustomer(customerId) {
      for (const [uid, row] of subscriptions) if (row.stripe_customer_id === customerId) return uid;
      return null;
    },
    async getLastEventAt(uid) {
      return subscriptions.get(uid)?.last_event_at || null;
    },
    async upsertSubscription(uid, write) {
      subscriptions.set(uid, { ...(subscriptions.get(uid) || {}), ...write });
    },
    async patchSettings(uid, patch) {
      settings.set(uid, { ...(settings.get(uid) || {}), ...patch });
    },
  };

  const getUser = async (authHeader) => {
    const token = (authHeader || "").replace(/^Bearer /, "");
    const id = tokens.get(token);
    return id ? { id } : null;
  };
  const isEntitled = async (uid) => isEntitledStatus(subscriptions.get(uid)?.status);
  const consumeQuestion = async (uid, month, limit) => {
    const key = `${uid}:${month}`;
    const used = usage.get(key) || 0;
    if (used >= limit) return { allowed: false, used };
    usage.set(key, used + 1);
    return { allowed: true, used: used + 1 };
  };
  const getUsage = async (uid, month) => usage.get(`${uid}:${month}`) || 0;
  const callLLM = async (messages) => {
    llmCalls.push(messages);
    return messages.some((m) => m.content.includes("Return JSON only")) ? '{"grossPay": 512.4, "hoursPaid": 42}' : "Here's your answer.";
  };

  return {
    subscriptions, settings, usage, llmCalls, tokens, store,
    signIn(uid) {
      const t = `token-${uid}`;
      tokens.set(t, uid);
      return `Bearer ${t}`;
    },
    zeroDeps: (extra = {}) => ({ getUser, isEntitled, consumeQuestion, getUsage, llmConfigured: true, callLLM, log: () => {}, ...extra }),
    payslipDeps: (extra = {}) => ({
      getUser, isEntitled, llmConfigured: true, callLLM, log: () => {},
      extractPdfText: async () => "ACME LTD PAYSLIP Gross pay 512.40 Hours 42 Net pay 450.00",
      ...extra,
    }),
  };
}

export function post(body, auth) {
  return new Request("https://example.test/fn", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(body),
  });
}

export const pdfBase64 = btoa("%PDF-1.4 fake");
