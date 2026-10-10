// stripe-webhook — Stripe calls this after payment events. It has NO user JWT, so
// this function must be deployed with verify_jwt = FALSE. We verify the Stripe
// signature instead, then write public.subscriptions (and the display mirror in
// profiles.settings) with the service-role key. Logic: ../_shared/webhook.ts
//
// Processing failures return 500 so Stripe retries the delivery.
//
// Required secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
// Injected:         SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { handleStripeWebhook, type StripeLikeEvent, type WebhookStore } from "../_shared/webhook.ts";
import { admin } from "../_shared/supabase.ts";
import { STRIPE_API_VERSION } from "../_shared/stripeConfig.ts";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");

const stripe = STRIPE_SECRET_KEY
  ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION, httpClient: Stripe.createFetchHttpClient() })
  : null;
const cryptoProvider = Stripe.createSubtleCryptoProvider();

const store: WebhookStore = {
  async findUserIdByCustomer(customerId) {
    const { data, error } = await admin
      .from("subscriptions")
      .select("user_id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    if (error) throw error;
    return data?.user_id || null;
  },
  async getLastEventAt(userId) {
    const { data, error } = await admin
      .from("subscriptions")
      .select("last_event_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data?.last_event_at || null;
  },
  async upsertSubscription(userId, write) {
    const { error } = await admin
      .from("subscriptions")
      .upsert({ user_id: userId, ...write, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
  },
  async patchSettings(userId, patch) {
    const { data, error } = await admin.from("profiles").select("settings").eq("id", userId).maybeSingle();
    if (error) throw error;
    if (!data) return; // no profile row yet; subscriptions is the source of truth
    const { error: upErr } = await admin
      .from("profiles")
      .update({ settings: { ...(data.settings || {}), ...patch } })
      .eq("id", userId);
    if (upErr) throw upErr;
  },
};

Deno.serve((req) =>
  handleStripeWebhook(req, {
    configured: !!stripe && !!WEBHOOK_SECRET,
    constructEvent: async (body, sig) =>
      (await stripe!.webhooks.constructEventAsync(body, sig, WEBHOOK_SECRET!, undefined, cryptoProvider)) as unknown as StripeLikeEvent,
    store,
  })
);
