// Stripe webhook processing, separated from Deno/Stripe SDK wiring so it can
// be unit tested. Billing rules are unchanged from the original function:
//   checkout.session.completed      -> active
//   customer.subscription.updated   -> Stripe's status (Zero+ if active/trialing)
//   customer.subscription.deleted   -> canceled
// What changed: state is written to public.subscriptions (server owned), the
// profiles.settings flags are kept only as a display mirror, out-of-order
// events are ignored, and processing failures return 500 so Stripe retries.

import { json } from "./http.ts";
import { isEntitledStatus } from "./entitlement.ts";

export type StripeLikeEvent = {
  id: string;
  type: string;
  created: number; // unix seconds
  // deno-lint-ignore no-explicit-any
  data: { object: any };
};

export type SubscriptionWrite = {
  status: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  last_event_at: string; // ISO
};

export interface WebhookStore {
  findUserIdByCustomer(customerId: string): Promise<string | null>;
  getLastEventAt(userId: string): Promise<string | null>;
  upsertSubscription(userId: string, write: SubscriptionWrite): Promise<void>;
  patchSettings(userId: string, patch: Record<string, unknown>): Promise<void>;
}

export type ApplyResult = "applied" | "ignored" | "stale";

// deno-lint-ignore no-explicit-any
function uidFromMeta(obj: any): string | undefined {
  return obj?.metadata?.supabase_user_id || obj?.client_reference_id || undefined;
}

// deno-lint-ignore no-explicit-any
function idOf(v: any): string | undefined {
  if (!v) return undefined;
  return typeof v === "string" ? v : v.id;
}

export async function applyStripeEvent(event: StripeLikeEvent, store: WebhookStore): Promise<ApplyResult> {
  const obj = event.data?.object;
  let status: string;
  let customer: string | undefined;
  let subscription: string | undefined;

  switch (event.type) {
    case "checkout.session.completed":
      status = "active";
      customer = idOf(obj?.customer);
      subscription = idOf(obj?.subscription);
      break;
    case "customer.subscription.updated":
      status = String(obj?.status || "none");
      customer = idOf(obj?.customer);
      subscription = idOf(obj?.id);
      break;
    case "customer.subscription.deleted":
      status = "canceled";
      customer = idOf(obj?.customer);
      subscription = idOf(obj?.id);
      break;
    default:
      return "ignored";
  }

  let uid = uidFromMeta(obj);
  if (!uid && customer) uid = (await store.findUserIdByCustomer(customer)) || undefined;
  if (!uid) return "ignored";

  const eventAt = new Date(event.created * 1000).toISOString();
  const last = await store.getLastEventAt(uid);
  if (last && new Date(last).getTime() > event.created * 1000) return "stale";

  const write: SubscriptionWrite = { status, last_event_at: eventAt };
  if (customer) write.stripe_customer_id = customer;
  if (subscription) write.stripe_subscription_id = subscription;
  try {
    await store.upsertSubscription(uid, write);
  } catch (e) {
    // ZC 113: the user deleted their account (their rows cascaded away), so
    // a later event for them has nowhere to go. Acknowledge it rather than
    // failing, which would make Stripe retry for days.
    if ((e as { code?: string })?.code === "23503") return "ignored";
    throw e;
  }

  // Display mirror for the existing UI. Protected from client writes by the
  // protect_billing_settings trigger; never used for authorisation.
  const mirror: Record<string, unknown> = { zeroPlus: isEntitledStatus(status), zeroPlusStatus: status };
  if (customer) mirror.stripeCustomerId = customer;
  if (subscription) mirror.stripeSubscriptionId = subscription;
  await store.patchSettings(uid, mirror);

  return "applied";
}

export type WebhookDeps = {
  configured: boolean;
  constructEvent(body: string, signature: string): Promise<StripeLikeEvent>;
  store: WebhookStore;
  log?: (...args: unknown[]) => void;
};

export async function handleStripeWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  const log = deps.log || console.error;
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!deps.configured) return json({ error: "not_configured" }, 500);

  const sig = req.headers.get("stripe-signature");
  if (!sig) return json({ error: "missing_signature" }, 400);

  const body = await req.text();
  let event: StripeLikeEvent;
  try {
    event = await deps.constructEvent(body, sig);
  } catch (e) {
    log("stripe-webhook bad signature", (e as Error)?.message || e);
    return json({ error: "bad_signature" }, 400);
  }

  try {
    const result = await applyStripeEvent(event, deps.store);
    return json({ received: true, result });
  } catch (e) {
    // Non-2xx so Stripe retries delivery (it retries with backoff for ~3 days).
    log("stripe-webhook processing failed", event.type, event.id, (e as Error)?.message || e);
    return json({ error: "processing_failed" }, 500);
  }
}
