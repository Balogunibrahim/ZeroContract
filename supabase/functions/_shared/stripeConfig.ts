// Audit S7: the Stripe API versions used by the Edge Functions, in one place.
//
// They differ on purpose and are kept exactly as they were live:
//   Checkout: 2025-03-31.basil. The account uses Stripe Managed Payments
//   (Stripe is merchant of record, automatic tax), and this is the version
//   that was live and tested before ZC 101.
//   Everything else (billing portal, webhook, account deletion): 2024-06-20.
//   These only create portal sessions, verify webhook signatures and cancel
//   subscriptions, which behave the same on both versions.
//
// The webhook's incoming event shape is set by the webhook endpoint's API
// version in the Stripe dashboard, not here. The webhook only reads fields
// that are the same on both versions (type, created, data.object.id,
// customer, subscription, status, metadata, client_reference_id); see
// tests/functions/stripeVersions.test.js.
//
// To align them later: change one constant, deploy to Stripe test mode, run a
// test checkout, portal session and cancellation, then deploy live.
// The SDK stays pinned at stripe@14.21.0 (esm.sh) in every function.

export const STRIPE_API_VERSION_CHECKOUT = "2025-03-31.basil";
export const STRIPE_API_VERSION = "2024-06-20";
