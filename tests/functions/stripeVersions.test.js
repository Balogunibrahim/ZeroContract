// Audit S7: Stripe API versions are defined once, unchanged from what is live,
// and the webhook handles events in either version's shape.
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { STRIPE_API_VERSION, STRIPE_API_VERSION_CHECKOUT } from "../../supabase/functions/_shared/stripeConfig.ts";
import { applyStripeEvent } from "../../supabase/functions/_shared/webhook.ts";
import { fromRoot } from "../helpers/paths.js";

const FN = fromRoot("supabase/functions");

describe("S7: one place for Stripe versions", () => {
  it("keeps the live versions exactly", () => {
    expect(STRIPE_API_VERSION_CHECKOUT).toBe("2025-03-31.basil");
    expect(STRIPE_API_VERSION).toBe("2024-06-20");
  });

  it("no function hard codes a version or a different SDK", () => {
    for (const d of readdirSync(FN).filter((d) => !d.startsWith("_") && statSync(join(FN, d)).isDirectory())) {
      const s = readFileSync(join(FN, d, "index.ts"), "utf8");
      expect(s, d).not.toMatch(/apiVersion:\s*["']/);
      for (const m of s.matchAll(/esm\.sh\/stripe@([\d.]+)/g)) expect(m[1], d).toBe("14.21.0");
    }
  });

  it("checkout uses the checkout version; the others use the default", () => {
    expect(readFileSync(join(FN, "create-checkout/index.ts"), "utf8")).toMatch(/apiVersion: STRIPE_API_VERSION_CHECKOUT/);
    for (const d of ["billing-portal", "stripe-webhook", "delete-account"]) expect(readFileSync(join(FN, d, "index.ts"), "utf8"), d).toMatch(/apiVersion: STRIPE_API_VERSION\b/);
  });
});

describe("S7: webhook reads only fields that are the same in both versions", () => {
  const store = () => {
    const writes = [];
    return {
      writes,
      findUserIdByCustomer: async () => null,
      getLastEventAt: async () => null,
      upsertSubscription: vi.fn(async (uid, w) => writes.push([uid, w])),
      patchSettings: vi.fn(async () => {}),
    };
  };
  const UID = "user-1";

  it("2024-06-20 shape: current_period_end on the subscription", async () => {
    const s = store();
    await applyStripeEvent({ id: "e1", type: "customer.subscription.updated", created: 1_790_000_000, data: { object: { id: "sub_1", customer: "cus_1", status: "active", current_period_end: 1_792_000_000, metadata: { supabase_user_id: UID } } } }, s);
    expect(s.writes[0]).toEqual([UID, expect.objectContaining({ status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" })]);
  });

  it("2025-03-31.basil shape: period fields moved to items; result identical", async () => {
    const s = store();
    await applyStripeEvent({ id: "e2", type: "customer.subscription.updated", created: 1_790_000_000, data: { object: { id: "sub_1", customer: "cus_1", status: "active", items: { data: [{ current_period_end: 1_792_000_000 }] }, metadata: { supabase_user_id: UID } } } }, s);
    expect(s.writes[0]).toEqual([UID, expect.objectContaining({ status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" })]);
  });

  it("checkout.session.completed with expanded objects (either version) still resolves ids", async () => {
    const s = store();
    await applyStripeEvent({ id: "e3", type: "checkout.session.completed", created: 1_790_000_000, data: { object: { customer: { id: "cus_1" }, subscription: { id: "sub_1" }, client_reference_id: UID } } }, s);
    expect(s.writes[0][1]).toMatchObject({ status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" });
  });
});
