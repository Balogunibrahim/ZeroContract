// delete-account (ZC 113): a signed in user permanently deletes their own
// account. Logic and safety rules: ../_shared/deleteAccount.ts
//
// Deploy with verify_jwt = true (the default). The function also verifies
// the token itself and only ever deletes the user the token belongs to.
//
// Secrets (server only, never sent to the browser):
//   Injected: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   Optional: STRIPE_SECRET_KEY (to cancel a live Zero+ subscription first)

import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { serveBrowser } from "../_shared/serve.ts";
import { STRIPE_API_VERSION } from "../_shared/stripeConfig.ts";
import { admin, getUser } from "../_shared/supabase.ts";
import { handleDeleteAccount } from "../_shared/deleteAccount.ts";

const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
const stripe = STRIPE_SECRET_KEY
  ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION, httpClient: Stripe.createFetchHttpClient() })
  : null;

serveBrowser((req) => {
  return handleDeleteAccount(req, {
    getUser,
    async getBilling(userId) {
      const { data, error } = await admin
        .from("subscriptions")
        .select("status, stripe_subscription_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    cancelSubscription: stripe
      ? async (subscriptionId) => {
          try {
            await stripe.subscriptions.cancel(subscriptionId);
            return "canceled";
          } catch (e) {
            // Already deleted in Stripe: nothing left to charge.
            if ((e as { code?: string })?.code === "resource_missing") return "already_gone";
            throw e;
          }
        }
      : undefined,
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
  });
});
