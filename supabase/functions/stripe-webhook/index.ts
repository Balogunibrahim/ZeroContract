// stripe-webhook — Stripe calls this after payment events. It has NO user JWT, so
// this function must be deployed with verify_jwt = FALSE. We verify the Stripe
// signature instead, then flip profiles.settings.zeroPlus using the service-role key.
//
// Required secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by the platform.)

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
const cryptoProvider = Stripe.createSubtleCryptoProvider();

// Merge a patch into a user's settings jsonb without clobbering other keys.
async function patchSettings(userId: string, patch: Record<string, unknown>) {
  const { data } = await admin.from("profiles").select("settings").eq("id", userId).maybeSingle();
  const settings = { ...(data?.settings || {}), ...patch };
  await admin.from("profiles").update({ settings }).eq("id", userId);
}

function uidFromMeta(obj: any): string | undefined {
  return obj?.metadata?.supabase_user_id || obj?.client_reference_id || undefined;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  if (!STRIPE_SECRET_KEY || !WEBHOOK_SECRET) {
    return new Response("not_configured", { status: 500 });
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY, {
    apiVersion: "2024-06-20",
    httpClient: Stripe.createFetchHttpClient(),
  });

  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, sig!, WEBHOOK_SECRET, undefined, cryptoProvider);
  } catch (e) {
    return new Response(`bad signature: ${String(e?.message || e)}`, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const uid = uidFromMeta(s);
        if (uid) {
          await patchSettings(uid, {
            zeroPlus: true,
            stripeCustomerId: (s.customer as string) || undefined,
            stripeSubscriptionId: (s.subscription as string) || undefined,
            zeroPlusStatus: "active",
          });
        }
        break;
      }
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const uid = uidFromMeta(sub);
        if (uid) {
          const active = sub.status === "active" || sub.status === "trialing";
          await patchSettings(uid, {
            zeroPlus: active,
            zeroPlusStatus: sub.status,
            stripeSubscriptionId: sub.id,
            stripeCustomerId: (sub.customer as string) || undefined,
          });
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const uid = uidFromMeta(sub);
        if (uid) await patchSettings(uid, { zeroPlus: false, zeroPlusStatus: "canceled" });
        break;
      }
      default:
        break;
    }
  } catch (e) {
    // Log but still 200 so Stripe doesn't hammer retries for our internal errors.
    console.error("webhook handler error", e);
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
