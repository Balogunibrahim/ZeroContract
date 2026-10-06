// create-checkout — starts a Stripe Checkout session for the Zero+ subscription.
// The signed-in user's JWT is required (verify_jwt = true). We look up their id +
// email, create (or reuse) a Stripe customer, and return a Checkout URL the client
// redirects to. On success, the stripe-webhook function flips settings.zeroPlus on.
//
// Required secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_ZEROPLUS, APP_URL
// (SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected.)
// The Stripe customer is read from public.subscriptions (server owned), never
// from the client editable profiles.settings.

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { getStripeCustomerId, getUser, isEntitled } from "../_shared/supabase.ts";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const PRICE = Deno.env.get("STRIPE_PRICE_ZEROPLUS");
const APP_URL = Deno.env.get("APP_URL") || "https://zerocontract.io";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  try {
    if (!STRIPE_SECRET_KEY || !PRICE) {
      return json({ error: "not_configured", message: "Payments aren't switched on yet." });
    }

    // Identify the signed-in user from their bearer token.
    const user = await getUser(req.headers.get("Authorization"));
    if (!user) return json({ error: "unauthenticated" }, 401);

    // Don't start a second subscription for someone already on Zero+.
    if (await isEntitled(user.id)) {
      return json({ error: "already_subscribed", message: "You're already on Zero+." });
    }

    const stripe = new Stripe(STRIPE_SECRET_KEY, {
      // Matches the version that was live before ZC 101 (set directly in Supabase).
      // deno-lint-ignore no-explicit-any
      apiVersion: "2025-03-31.basil" as any,
      httpClient: Stripe.createFetchHttpClient(),
    });

    // Reuse a saved customer if we have one, else let Checkout create one by email.
    const existingCustomer = (await getStripeCustomerId(user.id)) || undefined;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      // Account uses Stripe Managed Payments (Stripe = merchant of record), which
      // handles VAT/sales tax. Managed Payments requires automatic tax enabled.
      // Zero+ carries a tax code (set on the product / preset category) so Stripe
      // can compute tax. (Carried over from the live version before ZC 101.)
      automatic_tax: { enabled: true },
      line_items: [{ price: PRICE, quantity: 1 }],
      ...(existingCustomer ? { customer: existingCustomer } : { customer_email: user.email || undefined }),
      client_reference_id: user.id,
      subscription_data: { metadata: { supabase_user_id: user.id } },
      metadata: { supabase_user_id: user.id },
      allow_promotion_codes: true,
      success_url: `${APP_URL}/?checkout=success`,
      cancel_url: `${APP_URL}/?checkout=cancel`,
    });

    return json({ url: session.url });
  } catch (e) {
    console.error("create-checkout error", (e as Error)?.message || e);
    return json({ error: "server_error", message: "Couldn't start checkout. Please try again." }, 500);
  }
});
