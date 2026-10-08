# Production readiness audit (ZC 140)

Date: 8 October 2026. Audited `main` at `186edae` (all PRs up to #44 merged) and the live Supabase project `jsvpkkvlnixehpixkkhs`. The live checks were read only: advisors, migrations, edge function sources, the cron job definition and a select on `cron.job` with tokens redacted. Nothing in production was changed.

## Verdict

**Ready to release once the two blockers below are fixed or waived.** Every P0 ticket is complete. The blockers are a public reminders endpoint that leaks user ids, and a Settings switch for a feature that doesn't exist. Neither comes from V2 work: both were already live.

## 1. Tickets

| Ticket | Priority | Status | PR |
| :--- | :--- | :--- | :--- |
| ZC 001 Remove repository debris | P0 | Done | #3 |
| ZC 002 Dependency audit | P0 | Done | #28 |
| ZC 003 Linting and formatting | P1 | Done | #29, #30 |
| ZC 004 Testing foundation | P0 | Done | #4 |
| ZC 010 Break up App.jsx | P0 | Done | #36 |
| ZC 011 Shift service | P0 | Done | #32 |
| ZC 012 Profile service | P1 | Done | #33 |
| ZC 013 Authentication hook | P0 | Done | #34 |
| ZC 014 Shift data hook | P0 | Done | #35 |
| ZC 020 to 023 Financial domain, deterministic calculations, overnight and UK tax tests | P0 | Done | #4 |
| ZC 030 Design system | P0 | Done | #5 |
| ZC 031 Typography | P1 | Done | #37 |
| ZC 032 Spacing and surfaces | P1 | Done | #38 |
| ZC 033 Responsive shell | P0 | Done | #7 |
| ZC 040 Home redesign | P0 | Done | #6 |
| ZC 041 Home states | P1 | Done | #39 |
| ZC 050 Fast shift entry | P0 | Done | #8 |
| ZC 051 Shift form UX | P0 | Done | #9 |
| ZC 060 Work redesign | P0 | Done | #10 |
| ZC 061 Shift details | P1 | Done | #11 |
| ZC 070 Money redesign | P0 | Done | #12, #13 |
| ZC 071 Earnings breakdown | P0 | Done | #14 |
| ZC 080 to 082 Payslip checker, discrepancy engine, results UI | P0 | Done | #15, #16, #17 |
| ZC 090 to 092 Zero behaviour, context, actions | P0 | Done | #18, #19, #20 |
| ZC 100, 101 Stripe audit, server authoritative Zero+ | P0 | Done | #1 |
| ZC 110 RLS audit | P0 | Done, migration applied | #22 |
| ZC 111 Storage audit | P0 | Done | #23 |
| ZC 112 Session behaviour | P1 | Done | #26 |
| ZC 120 PWA audit | P1 | Done | #27 |
| ZC 121 Offline shift creation | P2 | Done | #40 |
| ZC 130 to 133 Empty, loading, error states, accessibility | P1 / P0 | Done | #41 to #44 |
| ZC 150 Postcode search and workplaces | P1 | Done | #25 |
| ZC 140 Readiness audit | P0 | This document | |
| ZC 141 Production checklist | P0 | Next | |

Housekeeping: PR #21 ("ZC 092: Zero actions") is still open. It duplicates #20, which was merged, so close it.

## 2. Blockers

### B1. `send-reminders` is a public endpoint that returns user ids

* **What it is:** the reminders function sends shift, payday and "you're owed" pushes. It's deployed with `verify_jwt: false` and checks nothing itself, so anyone with the URL can run it.
* **What it leaks:** its response includes a log with user ids ("no subscriptions found for user …") and push subscription ids.
* **Why it can't be called twice for the same shift:** each reminder is flagged as sent, so repeat calls don't send duplicates. Every call still queries every user's shifts with the service role.
* **How it runs:** `cron.job` "send-shift-reminders" calls it every 15 minutes with a Bearer token.
* **It isn't in the repo:** it's live only, so it isn't reviewed or tested. `docs/dependencies.md` already notes this.

**Status:** fixed in the repo (PR "Blocker B1"), not yet deployed. Rollout steps are in `docs/release/reminders-rollout.md`.

**Recommended fix (needs a deploy):**
* Add the function to the repo.
* Require a shared secret header from the cron job (or check that the token is the service role).
* Return only `{ ok, sent }` with no log.
* Pin `jsr:@supabase/supabase-js`.

### B2. The "Weekly earnings summary" switch does nothing

Settings shows "Weekly earnings summary, Sundays at 6pm", and it's on by default. Nothing reads `settings.weeklySummary` and nothing sends a weekly summary: the reminders function doesn't, and there's no other function or cron job.

**Recommended fix:** hide the switch until the feature exists, or build it as its own ticket.

## 3. Date-bound: before 6 April 2027

### D1. Tax rates exist only for 2026/27

`src/lib/tax.js` has one year, checked against GOV.UK and gov.scot on 6 October 2026. From 6 April 2027 the estimate falls back to 2026/27 rates without saying so.

**Fix:** add the 2027/28 rates when they're published. Also consider labelling an estimate as "using 2026/27 rates" when it falls back.

## 4. Should fix (recommended, not blocking)

| # | Area | Finding | Recommendation |
| :--- | :--- | :--- | :--- |
| S1 | Auth | Leaked password protection is off (Supabase advisor) | Turn it on in Supabase Auth settings |
| S2 | Auth | `email_exists` is a SECURITY DEFINER function anyone can call, so it allows account enumeration. Sign in uses it to tell "wrong password" from "no account" | Product decision: accept the trade off, or drop the check and always show the neutral message |
| S3 | Hosting | No security headers in `vercel.json` (CSP, `frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`). Vercel adds HSTS | Add the simple headers now, and a CSP in report only mode first (Supabase, Google Maps, Stripe redirect and Google Fonts need allowing) |
| S4 | Database | The repo has 2 migrations; the live database has 8. The first 6 (settings, employer, travel mode, `email_exists`, RLS and index, owed reminder) exist only in production, so the schema can't be rebuilt from the repo | Pull a baseline into `supabase/migrations` (read only from production) |
| S5 | Database | `pg_net` is installed in the `public` schema (advisor) | Low risk. Moving it touches the cron job, so do it with care or accept it |
| S6 | Performance | One 702 KB JS bundle (201 KB gzipped). Landing on a phone with 4x CPU slowdown: LCP 2.1 s on fast 4G, 5.6 s on a slow connection. Repeat visits load from the service worker cache | Split the landing and sign in pages from the app, and lazy load the payslip checker and Zero |
| S7 | Billing | Stripe API versions differ: checkout uses `2025-03-31.basil`; the portal and webhook use `2024-06-20` (on purpose, per code comments) | Align them in a later billing change, tested against Stripe |
| S8 | Functions | CORS is `*` on the JWT protected functions | Acceptable because every call needs a user token. Could narrow it to the app's domains |
| S9 | Repo | No branch protection on `main`; a private repo needs GitHub Pro for it (`docs/ci.md`) | Your call |

## 5. Areas reviewed and passing

**Security**
* RLS on every table; the isolation tests run against live and hardened policies (ZC 110).
* Zero+ access is decided on the server, from Stripe webhook state only (ZC 100, 101).
* Stripe webhook signatures are verified.
* The deployed `zero`, `parse-payslip`, `create-checkout`, `billing-portal` and `stripe-webhook` match the repo byte for byte.
* JWT verification is on for every user facing function.
* No service role or Stripe secret in the client bundle.
* `npm audit` shows 0 vulnerabilities.
* No payslip storage (ZC 111).
* Offline store holds shift fields only and is cleared on sign out (ZC 121).

**Calculations**
* One finance engine (`src/lib/finance`), with overnight, tax year and UK tax tests (ZC 020 to 023).
* The UI derives no figures of its own (ZC 010 and ZC 014 guard tests).
* 2026/27 rates sourced and checked.

**Billing**
* Checkout and portal go through Edge Functions with user JWTs.
* Entitlement is read from `subscriptions`, written only by the webhook.
* The client shows progress and errors (ZC 131, 132).

**PWA**
* Manifest and icons, NetworkFirst navigation with an offline fallback, safe update reload (ZC 120).
* Offline shift creation (ZC 121).

**Accessibility**
* WCAG 2.2 AA baseline: axe clean, keyboard dialogs, 44 px targets except the 320 px calendar (ZC 133, `docs/accessibility.md`).

**UX**
* Empty, loading and error states on every primary screen (ZC 041, 130 to 132).
* Responsive at 320, 390, 768 and 1280 px, light and dark.

**Quality**
* 826 tests: unit, render, PGlite RLS and offline IndexedDB.
* Lint with zero warnings in CI.
* Production build OK.

**Privacy**
* The policy matches what's stored, including offline shifts (#24, ZC 121).

## 6. Decisions needed

1. **B1:** approve fixing `send-reminders` (repo, secret check, no log in the response). This needs a deploy.
2. **B2:** hide the weekly summary switch, or build the feature.
3. **S1 to S9:** fix now, schedule, or waive. Each waiver gets recorded in the release checklist (ZC 141).
