import { describe, it, expect } from "vitest";
import { handleStripeWebhook } from "../../supabase/functions/_shared/webhook.ts";
import { handleZeroRequest } from "../../supabase/functions/_shared/zero.ts";
import { handleParsePayslip } from "../../supabase/functions/_shared/payslip.ts";
import { createServer, post, pdfBase64 } from "./fakes.js";

const UID = "user-1";
let t = 1_780_000_000;
const ev = (type, object) => ({ id: `evt_${t}`, type, created: t++, data: { object } });

const checkoutCompleted = () =>
  ev("checkout.session.completed", { customer: "cus_1", subscription: "sub_1", client_reference_id: UID, metadata: { supabase_user_id: UID } });
const subUpdated = (status) => ev("customer.subscription.updated", { id: "sub_1", customer: "cus_1", status, metadata: { supabase_user_id: UID } });
const subDeleted = () => ev("customer.subscription.deleted", { id: "sub_1", customer: "cus_1", status: "canceled", metadata: { supabase_user_id: UID } });

function webhookReq(signature = "t=1,v1=ok") {
  return new Request("https://example.test/stripe-webhook", {
    method: "POST",
    headers: signature ? { "stripe-signature": signature } : {},
    body: "{}",
  });
}

async function deliver(server, event, overrides = {}) {
  const res = await handleStripeWebhook(webhookReq(), {
    configured: true,
    constructEvent: async () => event,
    store: server.store,
    log: () => {},
    ...overrides,
  });
  return { status: res.status, body: await res.json() };
}

describe("stripe-webhook: failures are retried by Stripe", () => {
  it("returns 500 when processing fails", async () => {
    const s = createServer();
    const broken = { ...s.store, upsertSubscription: async () => { throw new Error("db down"); } };
    const r = await deliver(s, checkoutCompleted(), { store: broken });
    expect(r.status).toBe(500);
    expect(r.body.error).toBe("processing_failed");
  });

  it("returns 500 when the mirror write fails too", async () => {
    const s = createServer();
    const broken = { ...s.store, patchSettings: async () => { throw new Error("timeout"); } };
    expect((await deliver(s, checkoutCompleted(), { store: broken })).status).toBe(500);
  });

  it("returns 400 for a bad or missing signature", async () => {
    const s = createServer();
    const bad = await handleStripeWebhook(webhookReq(), {
      configured: true, store: s.store, log: () => {},
      constructEvent: async () => { throw new Error("No signatures found"); },
    });
    expect(bad.status).toBe(400);
    const missing = await handleStripeWebhook(webhookReq(null), { configured: true, store: s.store, log: () => {}, constructEvent: async () => checkoutCompleted() });
    expect(missing.status).toBe(400);
  });

  it("returns 500 when secrets are missing", async () => {
    const s = createServer();
    expect((await deliver(s, checkoutCompleted(), { configured: false })).status).toBe(500);
  });

  it("returns 200 for events it doesn't handle", async () => {
    const s = createServer();
    const r = await deliver(s, ev("invoice.paid", {}));
    expect(r.status).toBe(200);
    expect(r.body.result).toBe("ignored");
  });
});

describe("stripe-webhook: subscription lifecycle (existing billing rules)", () => {
  it("checkout grants Zero+, cancellation removes it from Zero and the payslip checker", async () => {
    const s = createServer();
    const auth = s.signIn(UID);
    const zero = (body) => handleZeroRequest(post(body, auth), s.zeroDeps());
    const payslip = () => handleParsePayslip(post({ pdf: pdfBase64 }, auth), s.payslipDeps());

    expect((await deliver(s, checkoutCompleted())).status).toBe(200);
    expect(s.subscriptions.get(UID)).toMatchObject({ status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" });
    expect(s.settings.get(UID)).toMatchObject({ zeroPlus: true, zeroPlusStatus: "active" });
    expect((await (await zero({ action: "usage" })).json()).plus).toBe(true);
    expect((await payslip()).status).toBe(200);

    await deliver(s, subDeleted());
    expect(s.subscriptions.get(UID).status).toBe("canceled");
    expect(s.settings.get(UID)).toMatchObject({ zeroPlus: false, zeroPlusStatus: "canceled" });
    expect((await (await zero({ action: "usage" })).json()).plus).toBe(false);
    expect((await payslip()).status).toBe(403);
  });

  it("a failed payment (past_due) removes access; recovery restores it", async () => {
    const s = createServer();
    await deliver(s, checkoutCompleted());
    await deliver(s, subUpdated("past_due"));
    expect(s.settings.get(UID).zeroPlus).toBe(false);
    await deliver(s, subUpdated("active"));
    expect(s.settings.get(UID).zeroPlus).toBe(true);
  });

  it("ignores an out-of-order older event", async () => {
    const s = createServer();
    const oldActive = subUpdated("active");
    await deliver(s, checkoutCompleted());
    await deliver(s, subDeleted());
    const r = await deliver(s, oldActive); // created before the deletion
    expect(r.body.result).toBe("stale");
    expect(s.subscriptions.get(UID).status).toBe("canceled");
  });

  it("finds the user by Stripe customer when metadata is missing", async () => {
    const s = createServer();
    await deliver(s, checkoutCompleted());
    await deliver(s, ev("customer.subscription.updated", { id: "sub_1", customer: "cus_1", status: "unpaid" }));
    expect(s.subscriptions.get(UID).status).toBe("unpaid");
  });
});
