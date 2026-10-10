// billing-portal — returns a Stripe Billing Portal URL so a Zero+ subscriber can
// update their card or cancel. Requires the signed-in user (verify_jwt = true).
//
// The Stripe customer comes from public.subscriptions (server owned), never from
// the client editable profiles.settings, so a user can only open their own portal.
//
// Required secrets: STRIPE_SECRET_KEY, APP_URL

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { serveBrowser } from "../_shared/serve.ts";
import { STRIPE_API_VERSION } from "../_shared/stripeConfig.ts";
import { getStripeCustomerId, getUser } from "../_shared/supabase.ts";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const APP_URL = Deno.env.get("APP_URL") || "https://zerocontract.io";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

serveBrowser(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);

  try {
    if (!STRIPE_SECRET_KEY) return json({ error: "not_configured", message: "Payments aren't switched on yet." });

    const user = await getUser(req.headers.get("Authorization"));
    if (!user) return json({ error: "unauthenticated" }, 401);

    const customer = await getStripeCustomerId(user.id);
    if (!customer) return json({ error: "no_customer", message: "No subscription found." });

    const stripe = new Stripe(STRIPE_SECRET_KEY, {
      apiVersion: STRIPE_API_VERSION,
      httpClient: Stripe.createFetchHttpClient(),
    });
    const portal = await stripe.billingPortal.sessions.create({
      customer,
      return_url: `${APP_URL}/`,
    });
    return json({ url: portal.url });
  } catch (e) {
    console.error("billing-portal error", (e as Error)?.message || e);
    return json({ error: "server_error", message: "Couldn't open billing right now." }, 500);
  }
});
