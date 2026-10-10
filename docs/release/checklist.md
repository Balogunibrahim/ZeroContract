# Release checklist (ZC 141)

Use this for every production release. Work top to bottom and tick each item. Copy the sign off table at the end into the release PR.

Two kinds of item:

* **Automated:** `npm run release:check` covers these. It's read only and never deploys.
* **Manual:** the item says where to look. Live database checks are read only (SELECT, or the dashboard).

Ground rules from the V2 programme still apply:

* Show and approve every database migration before applying it.
* Deploy Edge Functions only when the release owner says so.
* Never use a client editable setting as proof of Zero+.
* Never put service role credentials anywhere a client can reach.

## 0. Before you start

- [ ] Release from `main`, with every intended PR merged and CI green (test, lint, build, Vercel preview).
- [ ] Run `npm run release:check` and it reports "Automated checks passed". Note any warnings in the release PR.
- [ ] Read the latest readiness audit (`docs/release/readiness-audit.md`). Every blocker is fixed or explicitly waived below.

## 1. Database

- [ ] *Automated:* every file in `supabase/migrations` has a rollback in `supabase/rollbacks`.
- [ ] Each new migration was shown to and approved by the release owner before being applied, and applied through the normal Supabase migration flow.
- [ ] Live migration history matches the repo. Use the Supabase dashboard (Database, Migrations) or the CLI's migration list. Known gap: the 6 earliest live migrations aren't in the repo (audit S4).
- [ ] Supabase advisors: no new security or performance warnings since the last release (dashboard, Advisors).
- [ ] Backups: point in time recovery or the daily backup is on, and the last backup is recent (dashboard, Database, Backups).

## 2. RLS

- [ ] *Automated:* `tests/db/rls.test.js` passes (users see only their own rows; signed out sees nothing; live and hardened policies).
- [ ] Any new table has RLS enabled and policies scoped to `authenticated`, with `WITH CHECK` on writes. Add the table to `tests/db/harness.js` and to the RLS tests.
- [ ] Read only check on the live database:

  ```sql
  select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  ```

  This returns no rows.

## 3. Storage

- [ ] *Automated:* `tests/security/storage.test.js` passes. Payslip PDFs are never uploaded or kept, and figures stay in memory (`docs/security/storage-audit.md`).
- [ ] If a bucket was added: it's private, has owner scoped policies, serves files through short lived signed URLs only, and the privacy policy is updated.
- [ ] Offline store: IndexedDB holds shift fields only and is cleared on sign out (`tests/client/offlineShifts.test.js`).

## 4. Auth

- [ ] Sign in, sign up, Google, Apple, reset password and sign out (this device and everywhere) all work on the Vercel preview.
- [ ] Redirect URLs in Supabase Auth include production and the preview domains only.
- [ ] Leaked password protection is on, or explicitly waived (audit S1). Needs the Supabase Pro plan; the org is on Free (`docs/security/hardening.md`).
- [ ] Log in shows one message for a wrong password and an unknown email (audit S2; `tests/client/authEnumeration.test.jsx`).
- [ ] Migration `20261010060000_s2_revoke_email_exists` applied (with approval), and the advisor no longer lists `email_exists`.
- [ ] Session behaviour matches `docs/security/session-behaviour.md`: 30 minutes on screen idle, never on backgrounding.

## 5. Stripe

- [ ] Mode is correct: live keys in production, test keys everywhere else.
- [ ] The webhook endpoint `…/functions/v1/stripe-webhook` is registered for checkout, subscription updated and subscription deleted events, and its signing secret matches `STRIPE_WEBHOOK_SECRET`.
- [ ] `STRIPE_PRICE_ZEROPLUS` is the live Zero+ price.
- [ ] Test purchase on the preview with a Stripe test card. Zero+ appears only after the webhook (server authoritative, ZC 101), and "Manage billing" opens the portal.
- [ ] Cancel in the portal: Zero+ is removed after the webhook.
- [ ] *Automated:* `tests/functions/stripe-webhook.test.js` and `tests/functions/stripeVersions.test.js` pass.
- [ ] The webhook endpoint's API version (Stripe dashboard, Developers, Webhooks) is recorded here: ______ (audit S7; versions in `supabase/functions/_shared/stripeConfig.ts`).

## 6. Edge Functions

The deployed source must match the repo. Deploy only with the release owner's go ahead.

| Function | JWT verification | How it's protected | Test file |
| :--- | :--- | :--- | :--- |
| `zero` | on | user JWT; server side free tier counter | `tests/functions/zero.test.js` |
| `parse-payslip` | on | user JWT; Zero+ checked on the server | `tests/functions/payslip.test.js` |
| `create-checkout` | on | user JWT | `tests/functions/stripe-webhook.test.js` |
| `billing-portal` | on | user JWT | `tests/functions/stripe-webhook.test.js` |
| `delete-account` | on | user JWT; deletes only the caller's account, cancels a live Zero+ subscription first | `tests/functions/deleteAccount.test.js`, `tests/db/accountDeletion.test.js` |
| `stripe-webhook` | off | Stripe signature | `tests/functions/stripe-webhook.test.js` |
| `send-reminders` | off | `x-cron-secret` header (`docs/release/reminders-rollout.md`) | `tests/functions/reminders.test.js` |

- [ ] *Automated:* every function folder is in this table.
- [ ] Deployed JWT setting matches the table (dashboard, Edge Functions).
- [ ] Before deploying a browser function: production domains in Vercel → Domains match the allowlist (`docs/security/hardening.md`, S8).
- [ ] Functions are deployed one at a time **by name** (`supabase functions deploy <name>`). Never deploy all functions at once: that also redeploys `send-reminders`.
- [ ] Deployed source matches the repo for any function changed in this release (dashboard source view, or redeploy from `main`).
- [ ] `send-reminders` refuses an unauthenticated POST with 401, and `cron.job_run_details` shows successful runs every 15 minutes.
- [ ] Browser functions answer a preflight from `https://www.zerocontract.io` with 204 and from another origin with 403; none sends `Access-Control-Allow-Origin: *` (audit S8; `tests/functions/cors.test.js`).

## 7. Environment variables

**Client:** the app has no build time env vars. The Supabase URL and publishable key, the VAPID public key and the Google Maps browser key are public by design and live in the source.

- [ ] *Automated:* no server secret appears in the built bundle.
- [ ] The Google Maps key is restricted to the production and preview domains, and to the Maps JavaScript, Places and Geocoding APIs only (Google Cloud console).

**Edge Function secrets** (Supabase, Edge Functions, Secrets):

| Secret | Used by |
| :--- | :--- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | all (injected by Supabase) |
| `STRIPE_SECRET_KEY` | `create-checkout`, `billing-portal`, `stripe-webhook`, `delete-account` |
| `STRIPE_WEBHOOK_SECRET` | `stripe-webhook` |
| `STRIPE_PRICE_ZEROPLUS` | `create-checkout` |
| `APP_URL` | `create-checkout`, `billing-portal` (return URLs) |
| `OPENAI_API_KEY`, `ZERO_MODEL` | `zero`, `parse-payslip` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `send-reminders` |
| `REMINDERS_CRON_SECRET` | `send-reminders` (at least 32 characters; same value in Vault as `reminders_cron_secret`) |
| `CORS_ALLOWED_ORIGINS` | optional, all browser functions: comma separated origins that replace the default allowlist in `_shared/cors.ts` (audit S8) |

- [ ] *Automated:* every secret the functions read is listed in this table.
- [ ] Every secret above is set in production (names only; never paste values into PRs or chat).

## 8. Build

- [ ] *Automated:* lint (0 warnings), tests and production build pass. Note the first download JS size: 570 KiB (166 KiB gzip) after the S6 code splitting, from 738 KiB.
- [ ] The Vercel production deploy is the `main` commit being released.
- [ ] `vercel.json` rewrites and cache headers are intact: assets immutable, service worker files revalidate.
- [ ] Security headers are live: `curl -sI https://www.zerocontract.io` shows HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and the report only CSP (audit S3; `tests/release/securityHeaders.test.js`).
- [ ] No `[Report Only]` CSP messages in the browser console while using sign in, add shift with an address, weather, Zero, payslip and checkout. When clean, switch the header to `Content-Security-Policy`.

## 9. PWA

- [ ] *Automated:* `sw.js`, the manifest and the icons are in the build.
- [ ] On a phone: install from the browser, open from the home screen, and confirm the latest version loads. The update reload waits until the app is in the background (`docs/pwa-audit.md`).
- [ ] Offline: open the installed app, go offline, and add a shift. It shows "saved on this device", then uploads when you're back online (ZC 121).
- [ ] Push: turn on reminders and receive a test reminder.

## 10. Error monitoring

**Current state:** there's no client error reporting service. Server side errors are in the Supabase Edge Function logs and the Vercel logs, and crashes in the app show the error boundary screen (ZC 132).

- [ ] After deploy, check the Supabase function logs and the Vercel runtime logs for new errors: at 1 hour, then at 24 hours.
- [ ] Decision recorded: add client error monitoring (for example Sentry, which needs a privacy policy update and consent review), or continue with logs only.

## 11. Accessibility

- [ ] *Automated:* `tests/client/accessibility.test.jsx` passes.
- [ ] Keyboard pass on any changed screen: every Tab stop shows focus, dialogs close with Escape and return focus.
- [ ] axe check (browser extension or Playwright) on changed screens: no violations, in light and dark.
- [ ] Baseline and known exceptions: `docs/accessibility.md`.

## 12. Responsive QA

Check Home, Work (list, week, calendar), Money, Travel, Zero, Settings, Add shift, the shift details sheet, sign in and landing at each width, in light and dark:

- [ ] 320 px
- [ ] 390 px
- [ ] 768 px
- [ ] 1280 px

At every width:

- [ ] No sideways scrolling.
- [ ] Text isn't cut off.
- [ ] Touch targets are at least 44 px. The 320 px calendar is the documented exception.

## 13. Financial calculation tests

- [ ] *Automated:* the finance tests pass. They cover earnings, overnight shifts, the UK tax year, Income Tax and NI (including Scotland), student loans, payslip periods and discrepancies.
- [ ] *Automated:* tax rates cover today. The check warns 60 days before they run out (2026/27 ends 5 April 2027; audit D1).
- [ ] If tax rates changed: each figure is sourced (GOV.UK or gov.scot, with the date checked) in `src/lib/tax.js`, and the tests are updated.
- [ ] Spot check on the preview: a known week's shifts give the expected gross, tax, NI and take home.

## 14. After release

- [ ] Smoke test on production: sign in, add a shift, see it on Home and Money, then delete it.
- [ ] Watch the logs (section 10).
- [ ] Update `docs/release/readiness-audit.md`, or add a release note, with what shipped and any new waivers.

## Waivers and decisions

From the ZC 140 audit. Record the owner's decision before each release. Current status of S1 to S9 and the manual steps: `docs/security/hardening.md`.

### Security hardening release, 10 October 2026 (status record)

Released: PR #65 (merge `7a15980`), migration `20261010060000_s2_revoke_email_exists` and the browser Edge Functions `zero` (v9), `parse-payslip` (v5), `billing-portal` (v4), `create-checkout` (v7) and `delete-account` (v2). Evidence: `docs/security/hardening.md`, release record. **The audit is not complete.**

| Item | Status on 10 Oct 2026 |
|---|---|
| S2 `email_exists` | Deployed and verified: neutral log in message live; `anon` and `authenticated` cannot execute `email_exists`; advisor warnings gone |
| S3 headers | Deployed and verified; CSP **report only** |
| S4 migrations | Repo matches production history |
| S6 bundle | Deployed: first download 570.5 KiB (was 737.9) |
| S7 Stripe versions | Unchanged on purpose, centralised |
| S8 CORS | Deployed and verified on the five browser functions: unauthenticated requests get 401, `https://www.zerocontract.io` is allowed, `https://example.com` is blocked. `stripe-webhook` still has the old wildcard header and was not redeployed |
| S1 leaked passwords | Open: needs Supabase Pro |
| S5 `pg_net` | Open: separate decision |
| S9 branch protection | Open: needs GitHub Pro |
| Error monitoring | Open: decision pending |
| CSP enforcement | Open: decide Vercel toolbar handling (it also appears on production) and watch report only messages first |
| New subscriber checkout | Open: needs a free test account and a full checkout test |
| Smoke tests outstanding | Wrong password and unknown email message (owner), Maps dropdown seen on screen, new subscriber checkout |

`send-reminders` and `stripe-webhook` were not deployed in this release.

| Item | Decision | Owner | Date |
| :--- | :--- | :--- | :--- |
| B1 `send-reminders` lock down (PR #46, deploy pending) | | | |
| B2 Weekly earnings summary switch (hide or build) | | | |
| D1 2027/28 tax rates (before 6 April 2027) | | | |
| S1 Leaked password protection | | | |
| S2 `email_exists` account enumeration | | | |
| S3 Security headers / CSP | | | |
| S4 Baseline the early migrations into the repo | | | |
| S5 `pg_net` in public | | | |
| S6 Bundle size / code splitting | | | |
| S7 Stripe API versions | | | |
| S8 CORS on JWT functions | | | |
| S9 Branch protection | | | |
| Error monitoring | | | |

## Sign off

| Area | Checked by | Date | Notes |
| :--- | :--- | :--- | :--- |
| Database | | | |
| RLS | | | |
| Storage | | | |
| Auth | | | |
| Stripe | | | |
| Edge Functions | | | |
| Environment variables | | | |
| Build | | | |
| PWA | | | |
| Error monitoring | | | |
| Accessibility | | | |
| Responsive QA | | | |
| Financial calculation tests | | | |
