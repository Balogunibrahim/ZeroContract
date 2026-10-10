// ZC 113: the delete-account Edge Function logic.
import { describe, it, expect, vi } from "vitest";
import { handleDeleteAccount, MESSAGES, hasLiveSubscription } from "../../supabase/functions/_shared/deleteAccount.ts";
import { applyStripeEvent } from "../../supabase/functions/_shared/webhook.ts";
import { withCors, allowedOrigins } from "../../supabase/functions/_shared/cors.ts";

const ALICE = "11111111-1111-1111-1111-111111111111";
const BOB = "22222222-2222-2222-2222-222222222222";

/** Users, their billing rows and a token map, with deleteUser cascading like the database. */
function server({ billing = {}, stripe = true, cancelFails = false, deleteFails = false } = {}) {
  const users = new Set([ALICE, BOB]);
  const rows = new Map([[ALICE, billing[ALICE] ?? null], [BOB, billing[BOB] ?? null]]);
  const tokens = new Map([["token-alice", ALICE], ["token-bob", BOB]]);
  const calls = { cancel: [], deleted: [] };
  const logs = [];
  const deps = {
    getUser: async (h) => {
      const id = tokens.get((h || "").replace(/^Bearer /, ""));
      return id && users.has(id) ? { id, email: `${id}@example.com` } : null;
    },
    getBilling: async (uid) => rows.get(uid) ?? null,
    cancelSubscription: stripe
      ? async (sub) => { calls.cancel.push(sub); if (cancelFails) throw new Error("stripe down"); return "canceled"; }
      : undefined,
    deleteUser: async (uid) => {
      if (deleteFails) throw new Error("auth admin failed: secret sk_live_xxx");
      calls.deleted.push(uid);
      users.delete(uid);
      rows.delete(uid);
    },
    log: (...a) => logs.push(a.join(" ")),
  };
  return { users, rows, calls, logs, deps };
}

const req = (token, body = { confirm: true }, method = "POST") =>
  new Request("https://example.test/functions/v1/delete-account", {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

async function call(s, ...args) {
  const res = await handleDeleteAccount(req(...args), s.deps);
  return { status: res.status, body: await res.json(), headers: res.headers };
}

describe("delete-account: who can delete", () => {
  it("a. deletes the signed in user's own account", async () => {
    const s = server();
    const r = await call(s, "token-alice");
    expect(r).toMatchObject({ status: 200, body: { deleted: true } });
    expect(s.calls.deleted).toEqual([ALICE]);
    expect(s.users.has(ALICE)).toBe(false);
    expect(s.users.has(BOB)).toBe(true);
  });

  it("b. ignores any user id in the body: Alice can never delete Bob", async () => {
    for (const body of [
      { confirm: true, userId: BOB },
      { confirm: true, user_id: BOB },
      { confirm: true, id: BOB, sub: BOB },
      { confirm: true, user: { id: BOB } },
    ]) {
      const s = server();
      const r = await call(s, "token-alice", body);
      expect(r.status).toBe(200);
      expect(s.calls.deleted).toEqual([ALICE]);
      expect(s.users.has(BOB)).toBe(true);
    }
  });

  it("c. rejects requests with no token, a bad token or a deleted user's token", async () => {
    const s = server();
    for (const token of [null, "", "token-nobody", "not-a-jwt"]) {
      const r = await call(s, token);
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: "unauthenticated", message: MESSAGES.unauthenticated });
    }
    await call(s, "token-alice");
    expect((await call(s, "token-alice")).status).toBe(401); // already deleted
    expect(s.calls.deleted).toEqual([ALICE]);
  });

  it("c. rejects when the auth check itself fails, without deleting", async () => {
    const s = server();
    s.deps.getUser = async () => { throw new Error("auth down"); };
    expect((await call(s, "token-alice")).status).toBe(401);
    expect(s.calls.deleted).toEqual([]);
  });

  it("needs an explicit { confirm: true }", async () => {
    for (const body of [{}, { confirm: "true" }, { confirm: 1 }, "not json", "null", []]) {
      const s = server();
      const r = await call(s, "token-alice", body);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("not_confirmed");
      expect(s.calls.deleted).toEqual([]);
    }
  });

  it("only accepts POST", async () => {
    const s = server();
    expect((await call(s, "token-alice", undefined, "GET")).status).toBe(405);
    expect((await call(s, "token-alice", { confirm: true }, "DELETE")).status).toBe(405);
    expect(s.calls.deleted).toEqual([]);
  });

  it("answers the browser's preflight from the app with CORS headers (S8 allowlist)", async () => {
    const h = withCors((r) => handleDeleteAccount(r, server().deps), allowedOrigins());
    const res = await h(new Request("https://x.test", { method: "OPTIONS", headers: { Origin: "https://www.zerocontract.io" } }));
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("authorization");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://www.zerocontract.io");
  });
});

describe("delete-account: Zero+ billing", () => {
  it("cancels a live subscription in Stripe before deleting", async () => {
    const s = server({ billing: { [ALICE]: { status: "active", stripe_subscription_id: "sub_A" } } });
    const order = [];
    const cancel = s.deps.cancelSubscription;
    s.deps.cancelSubscription = async (id) => { order.push("cancel"); return cancel(id); };
    const del = s.deps.deleteUser;
    s.deps.deleteUser = async (id) => { order.push("delete"); return del(id); };
    expect((await call(s, "token-alice")).status).toBe(200);
    expect(s.calls.cancel).toEqual(["sub_A"]);
    expect(order).toEqual(["cancel", "delete"]);
  });

  it("treats trialing, past_due and unpaid as live", () => {
    for (const status of ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]) {
      expect(hasLiveSubscription({ status, stripe_subscription_id: "sub_1" }), status).toBe(true);
    }
    for (const row of [null, { status: "canceled", stripe_subscription_id: "sub_1" }, { status: "incomplete_expired", stripe_subscription_id: "sub_1" }, { status: "active", stripe_subscription_id: null }]) {
      expect(hasLiveSubscription(row)).toBe(false);
    }
  });

  it("does not call Stripe for free users or ended subscriptions", async () => {
    const s = server({ billing: { [ALICE]: { status: "canceled", stripe_subscription_id: "sub_old" } } });
    expect((await call(s, "token-alice")).status).toBe(200);
    expect(s.calls.cancel).toEqual([]);
    const free = server();
    await call(free, "token-alice");
    expect(free.calls.cancel).toEqual([]);
  });

  it("deletes nothing if Stripe can't cancel", async () => {
    const s = server({ billing: { [ALICE]: { status: "active", stripe_subscription_id: "sub_A" } }, cancelFails: true });
    const r = await call(s, "token-alice");
    expect(r).toMatchObject({ status: 502, body: { error: "billing", message: MESSAGES.billing } });
    expect(s.calls.deleted).toEqual([]);
    expect(s.users.has(ALICE)).toBe(true);
  });

  it("deletes nothing if a subscription is live but Stripe isn't configured", async () => {
    const s = server({ billing: { [ALICE]: { status: "active", stripe_subscription_id: "sub_A" } }, stripe: false });
    expect((await call(s, "token-alice")).status).toBe(503);
    expect(s.calls.deleted).toEqual([]);
  });

  it("deletes nothing if the billing lookup fails", async () => {
    const s = server();
    s.deps.getBilling = async () => { throw new Error("db down"); };
    expect((await call(s, "token-alice")).status).toBe(502);
    expect(s.calls.deleted).toEqual([]);
  });
});

describe("delete-account: safe errors and logs", () => {
  it("returns a fixed message when deletion fails, never the internal error", async () => {
    const s = server({ deleteFails: true });
    const r = await call(s, "token-alice");
    expect(r).toMatchObject({ status: 500, body: { error: "server_error", message: MESSAGES.failed } });
    expect(JSON.stringify(r.body)).not.toMatch(/sk_live|auth admin/);
  });

  it("never logs the token, the email or the user id", async () => {
    const s = server({ billing: { [ALICE]: { status: "active", stripe_subscription_id: "sub_A" } }, cancelFails: true });
    await call(s, "token-alice");
    s.deps.cancelSubscription = undefined;
    await call(s, "token-alice");
    const all = s.logs.join("\n");
    expect(s.logs.length).toBeGreaterThan(0);
    for (const secret of ["token-alice", "Bearer", ALICE, "@example.com"]) expect(all).not.toContain(secret);
  });

  it("the success response carries no account details", async () => {
    const r = await call(server(), "token-alice");
    expect(r.body).toEqual({ deleted: true });
  });
});

describe("stripe-webhook after an account is deleted", () => {
  const ev = { id: "evt_1", type: "customer.subscription.deleted", created: 1_790_000_000, data: { object: { id: "sub_A", customer: "cus_A", metadata: { supabase_user_id: ALICE } } } };
  const store = (err) => ({
    findUserIdByCustomer: async () => null,
    getLastEventAt: async () => null,
    upsertSubscription: async () => { throw err; },
    patchSettings: vi.fn(),
  });

  it("acknowledges the event instead of failing when the user no longer exists", async () => {
    const s = store(Object.assign(new Error('insert or update on table "subscriptions" violates foreign key constraint'), { code: "23503" }));
    expect(await applyStripeEvent(ev, s)).toBe("ignored");
    expect(s.patchSettings).not.toHaveBeenCalled();
  });

  it("still fails other database errors so Stripe retries", async () => {
    await expect(applyStripeEvent(ev, store(Object.assign(new Error("timeout"), { code: "57014" })))).rejects.toThrow("timeout");
  });
});
