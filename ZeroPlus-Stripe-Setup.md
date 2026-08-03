# Zero+ Paywall — Stripe Setup Checklist

Everything in the app is built and deployed. To switch payments on, you just need a
Stripe account, one product, and five secrets pasted into Supabase. You paste the
keys yourself — never share your secret key with anyone (including me).

**Your webhook URL (you'll need it in step 4):**
```
https://jsvpkkvlnixehpixkkhs.supabase.co/functions/v1/stripe-webhook
```

---

## 1. Create a Stripe account
Go to https://stripe.com and sign up. You can build everything in **Test mode**
first (toggle top-right) and switch to live later — the steps are identical.

## 2. Create the Zero+ product & price
1. Dashboard → **Product catalogue** → **+ Add product**.
2. Name: `Zero+`. Description: "Unlimited Zero + payslip checker".
3. Pricing: **Recurring**, **£2.99**, billing period **Monthly**.
4. Save, then open the price and copy its ID — it looks like `price_1abc...`.
   This is your **`STRIPE_PRICE_ZEROPLUS`**.

## 3. Get your API key
Dashboard → **Developers → API keys** → copy the **Secret key** (`sk_test_...` in
test mode, `sk_live_...` in live). This is **`STRIPE_SECRET_KEY`**.

## 4. Create the webhook
1. Dashboard → **Developers → Webhooks** → **+ Add endpoint**.
2. Endpoint URL: paste the webhook URL from the top of this doc.
3. **Select events to send** — add these three:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Add endpoint, then click it and **reveal the Signing secret** (`whsec_...`).
   This is **`STRIPE_WEBHOOK_SECRET`**.

## 5. Turn on the Customer Portal (for cancellations)
Dashboard → **Settings → Billing → Customer portal** → **Activate**. This powers the
"Manage subscription" button in the app's Profile tab.

## 6. Paste the secrets into Supabase
Supabase → your project → **Edge Functions → Secrets → Add new secret**. Add each:

| Name | Value |
|------|-------|
| `STRIPE_SECRET_KEY` | `sk_test_...` (from step 3) |
| `STRIPE_PRICE_ZEROPLUS` | `price_...` (from step 2) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` (from step 4) |
| `APP_URL` | `https://zerocontract.io` |

(`OPENAI_API_KEY` is already set. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
are injected automatically — you don't add those.)

## 7. Ship the app code
The client changes (paywall, upgrade buttons, success handling) are in your project.
Deploy them the usual way:
```
git add . && git commit -m "Add Zero+ Stripe paywall" && git push
```

---

## How to test it
1. Open the app, sign in, tap **Go Zero+** (Zero tab, Money tab, or Profile).
2. On Stripe Checkout (test mode) use card `4242 4242 4242 4242`, any future
   expiry, any CVC and postcode.
3. After paying you're returned to the app; within a second or two you'll see the
   "You're on Zero+" toast and unlimited Zero + the payslip checker unlock.
4. In **Profile → Subscription → Manage subscription** you can cancel; the app
   flips back to free automatically when the subscription ends.

## What's already done (no action needed)
- `create-checkout`, `stripe-webhook`, and `billing-portal` edge functions deployed
  (webhook correctly runs without JWT verification so Stripe can reach it).
- Paywall sheet wired to every "Go Zero+" prompt, the payslip checker gate, and the
  Profile tab.
- `settings.zeroPlus` flips on/off automatically from Stripe events — no database
  migration was required.

## Going live later
Repeat steps 2–4 in **live mode** (new product, live `sk_live_...` key, live webhook
+ signing secret) and update the three Stripe secrets in Supabase with the live
values. Everything else stays the same.

## Cost guardrails to set before launch
- **Stripe**: fees are ~1.5% + 20p per successful UK card charge; nothing to cap.
- **OpenAI**: set a monthly spend limit (Zero + payslip parsing both call it).
- **Supabase / Vercel**: watch free-tier limits as usage grows.
