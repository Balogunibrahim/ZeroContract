// Exact copy of the create-checkout that was live (version 5, verify_jwt = true)
// before the ZC 101 rollout on 2026-10-06. It had drifted from the repo
// (automatic_tax + newer Stripe API version were added directly in Supabase).
// Kept for rollback only. zero, parse-payslip and billing-portal matched git
// commit 101e4d7 apart from comments, so restore those from git if needed.
// create-checkout — starts a Stripe Checkout session for the Zero+ subscription.
// The signed-in user's JWT is required (verify_jwt = true). We look up their id +
// email, create (or reuse) a Stripe customer, and return a Checkout URL the client
// redirects to. On success, the stripe-webhook function flips settings.zeroPlus on.
//
// Required secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_ZEROPLUS, APP_URL
// (SUPABASE_URL and SUPABASE_ANON_KEY are injected by the platform.)

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const PRICE = Deno.env.get("STRIPE_PRICE_ZEROPLUS");
const APP_URL = Deno.env.get("APP_URL") || "https://zerocontract.io";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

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
    const authHeader = req.headers.get("Authorization") || "";
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: uErr } = await supabase.auth.getUser();
    if (uErr || !user) return json({ error: "unauthenticated" }, 401);

    const stripe = new Stripe(STRIPE_SECRET_KEY, {
      apiVersion: "2025-03-31.basil",
      httpClient: Stripe.createFetchHttpClient(),
    });

    // Reuse a saved customer if we have one, else let Checkout create one by email.
    const settings = (await supabase.from("profiles").select("settings").eq("id", user.id).maybeSingle())
      .data?.settings || {};
    const existingCustomer: string | undefined = settings?.stripeCustomerId;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      // Account uses Stripe Managed Payments (Stripe = merchant of record), which
      // handles VAT/sales tax. Managed Payments requires automatic tax enabled.
      // Zero+ carries a tax code (set on the product / preset category) so Stripe
      // can compute tax; £2.99 is treated as tax-inclusive.
      automatic_tax: { enabled: true },
      line_items: [{ price: PRICE, quantity: 1 }],
      ...(existingCustomer ? { customer: existingCustomer } : { customer_email: user.email }),
      client_reference_id: user.id,
      subscription_data: { metadata: { supabase_user_id: user.id } },
      metadata: { supabase_user_id: user.id },
      allow_promotion_codes: true,
      success_url: `${APP_URL}/?checkout=success`,
      cancel_url: `${APP_URL}/?checkout=cancel`,
    });

    return json({ url: session.url });
  } catch (e) {
    return json({ error: "server_error", message: String(e?.message || e) }, 500);
  }
});
