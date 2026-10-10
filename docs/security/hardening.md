# Security hardening: audit S1 to S9 and error monitoring

Branch `zc-security-hardening`, 10 October 2026. Follows up the ZC 140 audit
(`docs/release/readiness-audit.md`, section 4). Every finding was re checked
against `main` (`fbf45b3`) and the live project, read only, before any change.
Nothing in production was changed: no SQL run, no deploy, no dashboard setting.

## Summary

| | Finding (ZC 140) | Status now | Type |
|---|---|---|---|
| S1 | Leaked password protection off | **Open.** Needs the Supabase Pro plan; the org is on Free | Dashboard, plan |
| S2 | `email_exists` allows account enumeration | **Fixed in code**; revoke migration ready, **not applied** | Code + migration |
| S3 | No security headers | **Fixed in code**; CSP is report only until checked live | Code (deploy via Vercel) |
| S4 | Repo migrations differ from production | **Fixed in repo**: history now matches production exactly | Repo only |
| S5 | `pg_net` registered in `public` | **Open, low risk**; documented, proposed SQL below, not run | Proposal |
| S6 | One 738 KiB bundle | **Improved**: first download down 23% | Code |
| S7 | Stripe API versions differ | **Documented and centralised**, unchanged on purpose | Code (no behaviour change) |
| S8 | `*` CORS on JWT functions | **Fixed in code**: explicit allowlist; needs function deploys | Code (deploy) |
| S9 | No branch protection | **Open**: GitHub returns 403 for this private repo on the free plan | GitHub plan |
| | Error monitoring | **Open**: options below, awaiting approval | Decision |

## S1. Leaked password protection

* **Checked:** the Supabase security advisor still reports `auth_leaked_password_protection`. `get_organization` shows the org `baloooapp` is on the **Free** plan, and Supabase's docs say leaked password protection is "available on the Pro Plan and above". It cannot be enabled without upgrading, and nothing here tries to.
* **Setting:** Dashboard → Authentication → Providers → Email (or Auth → Password security): **Prevent use of leaked passwords**. The same page also controls minimum length and required characters.
* **User impact once on:** sign up, password reset and password change reject passwords found in Have I Been Pwned (checked by hash prefix, so the password never leaves Supabase in full). Existing passwords keep working until changed. Supabase returns a `weak_password` error with reason `pwned`.
* **Code ready:** sign up and the reset password screen now show "This password has appeared in a data breach. Please choose a different one." for that error (`passwordUpdateMessage`, `signupErrorMessage`), instead of a raw message.
* **Free plan options now:** raise the minimum length and require mixed characters in the same dashboard page. The app checks 8 characters on the client; if the minimum is raised, update `AUTH_MESSAGES.weakPassword` and the client check to match.

## S2. Email enumeration

Behaviour verified in code and against Supabase's responses:

| Flow | Before | Now |
|---|---|---|
| Log in, wrong password or unknown email | Called `email_exists`, then said "That password isn't right" (account exists) or "We couldn't find an account for …" (no account) | One message for both: "Email or password is incorrect. Try again, or reset your password below." No database lookup |
| Password reset | "If that email has an account, a reset link is on its way" | Unchanged (already neutral) |
| Sign up with an existing email | With email confirmation on (it is), Supabase answers exactly as for a new email | Unchanged. The "already exists" mapping only applies if Supabase itself reports it (confirmation off) |
| "Email not confirmed" | Supabase only returns it after a correct password | Unchanged |
| Reset password screen | Showed `error.message` raw | Normalised (`passwordUpdateMessage`): no `{}`, no internals |

Trade off: an unknown email is no longer sent to Sign up with the address filled in. "New here? Create an account" stays on the log in screen.

**Database:** `email_exists` is SECURITY DEFINER and executable by `anon` and `authenticated` (advisor warnings 0028, 0029). Migration `supabase/migrations/20261010060000_s2_revoke_email_exists.sql` revokes that; `service_role` keeps access. **Not applied.** Order: either way is safe (an older cached app that still calls it gets an error and falls back to the neutral message). Rollback: `supabase/rollbacks/20261010060000_s2_revoke_email_exists.down.sql`. Verify after: the two advisor warnings disappear; `select has_function_privilege('anon','public.email_exists(text)','execute')` returns false.

## S3. Security headers

Added to `vercel.json` for every path (the existing cache rules and SPA rewrite are unchanged):

| Header | Value | Why |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000` | HTTPS only for two years. `includeSubDomains`/`preload` left off until every subdomain is confirmed HTTPS |
| `X-Content-Type-Options` | `nosniff` | |
| `X-Frame-Options` | `DENY` | Stops clickjacking (enforced now; `frame-ancestors` in a report only CSP is not) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Sends the origin cross site, which the Google Maps key's referrer restriction needs. `no-referrer` would break Maps |
| `Permissions-Policy` | camera, microphone, payment, USB, topics off; geolocation self | The weather card asks for location |
| `Content-Security-Policy-Report-Only` | see `vercel.json` | Built from what the app loads: Supabase (`https` and `wss`), Google Maps (`*.googleapis.com`, `*.gstatic.com`, `*.google.com`), Google Fonts, open meteo. No `unsafe-inline` or `unsafe-eval` for scripts |

`style-src 'unsafe-inline'` is needed: Google Maps injects `<style>` elements, and the timesheet print view is an `srcdoc` iframe (which inherits the page's CSP) with a `<style>` block. Stripe Checkout, the billing portal and Google/Apple sign in are full page redirects, which CSP does not restrict.

**Google Maps entries:** the policy includes Google's documented allowlist for the Maps JavaScript API:
* `blob:` in `script-src`, `worker-src` and `connect-src`;
* `*.ggpht.com` and `*.googleusercontent.com` in `img-src`;
* `data:` in `connect-src`;
* `*.google.com` in `frame-src`.

`'unsafe-eval'` is deliberately **not** included. If report only messages show Maps needs it, decide then. `blob:` scripts can only come from code already running on the page, so it does not open a new injection route.

**Vercel preview toolbar:** `vercel.live` is deliberately not allowed. Once the CSP is enforced, the comments toolbar stops working on preview deployments only; production is unaffected. To keep it, allow `https://vercel.live` in `script-src`, `connect-src`, `img-src` and `frame-src` before enforcing.

**Tested here:**
* The production build was served with the CSP **enforced**: the landing page rendered, the service worker registered, and there were no violations.
* Signed in screens (Maps autocomplete, weather) could not be exercised without network access, hence report only.

**Enforcing is a separate, later change:**
1. After deploy, use the app for a few days: sign in, add a shift with an address, weather, Zero, payslip and checkout.
2. Watch the browser console for `[Report Only]` CSP messages and fix any.
3. Rename the header to `Content-Security-Policy` in its own PR.

Rollback: revert `vercel.json` (Vercel redeploys).

## S4. Migration history

Production (`supabase_migrations.schema_migrations`) had 10 migrations; the repo had 4, and two of those had different versions from production:

| Production version | Repo before | Now |
|---|---|---|
| 6 migrations 2026‑07‑20 to 2026‑08‑03 | missing | added, SQL copied **verbatim** from production's `statements` column (md5 checked) |
| `20261006170000`, `20261007120000` | same | unchanged |
| `20261008154434_zc175_shift_timesheet` | `20261008160000_…` | renamed (same SQL, whitespace only differs) |
| `20261008182514_auth_user_delete_cascade` | `20261008180000_…` | renamed (identical SQL) |

Before this, `supabase db push` would have treated the two misnamed files as new and tried to run them again (the Timesheet one would fail on existing columns). Now the repo is production's history exactly, plus one pending migration (S2). `tests/db/migrationHistory.test.js` pins the list; the release check exempts the six historical files from the rollback rule (a rollback would drop live columns).

**Still unresolved:** the base tables (`profiles`, `shifts`, `push_subscriptions`) were created in the dashboard before migrations were used, so no migration creates them and the schema still cannot be rebuilt from the repo alone. Safest fix, done by you with the Supabase CLI and the database password (not available here): `supabase db dump --schema public -f supabase/schema_baseline.sql` read only, commit it as documentation (not a migration), and use it to seed local databases. **Do not** create a "baseline" migration with an old timestamp or run `db push` to "repair".

## S5. `pg_net` in `public`

* **Checked:** `pg_net` 0.20.3 is registered with schema `public`, but all of its objects (12 functions, 3 tables) live in the `net` schema. Nothing of pg_net's is in `public`, so the exposure the advisor describes is minimal: no pg_net function is reachable through the API's `public` schema.
* **Dependency:** the cron job `send-shift-reminders` (every 15 minutes, last 20 runs succeeded) calls `net.http_post`. No other code uses pg_net.
* **Why not just move it:** pg_net is not relocatable (`ALTER EXTENSION … SET SCHEMA` fails). The only way is drop and recreate, which deletes queued requests and stored responses and briefly breaks the cron job.
* **Recommendation:** accept the advisor warning (record it in the waivers table), or do it in a quiet window. Proposed SQL, **not added as a migration and not run**:

```sql
-- Prerequisites: approval; a quiet period (between cron runs); no pending net requests.
-- select count(*) from net.http_request_queue;   -- expect 0
begin;
drop extension pg_net;
create extension pg_net schema extensions;
commit;
-- Verify: select extnamespace::regnamespace from pg_extension where extname = 'pg_net'; -- extensions
-- and the next cron.job_run_details row for send-shift-reminders succeeds.
-- Rollback: drop extension pg_net; create extension pg_net schema public;
```

The cron command calls `net.http_post`, which stays in `net`, so the job definition does not change. The send-reminders rollout (`docs/release/reminders-rollout.md`) is separate and unaffected.

## S6. Bundle size

Measured with the same method (gzip level 9, KiB) on `main` and on this branch:

| | Before (`main`) | After |
|---|---|---|
| JS in the first download | 737.9 KiB (210.1 gzip), 1 file | **570.5 KiB (165.6 gzip)**: entry + JSX runtime |
| Change | | −167 KiB raw (−23%), −44.5 KiB gzip (−21%) |
| All JS | 737.9 KiB | 744.8 KiB in 16 files |

New on demand chunks: MoneyTab 51.7 (with the payslip checker and comparison), ProfileTab 32.0, PlannerTab 26.4, ZeroTab 22.1, PrivacyPolicy 15.1, TravelTab 9.5, timesheetDocument 6.4, Paywall 4.8, ShiftTimesheet 4.0, ResetPassword 3.7 KB.

* Home, the add shift form, auth and landing stay in the first download, so first render and offline shift creation are unchanged. The service worker precaches every chunk, so offline navigation works after the first visit.
* Once signed in, the other screens are prefetched while the browser is idle.
* A page older than the current deploy reloads once if its chunk is gone (`loadChunk`); a second failure shows the existing "Retry" screen, so it cannot loop.
* Not changed: the Supabase client (about 190 KB, including realtime and storage, which the app doesn't use) and React DOM (174 KB). Trimming Supabase would mean replacing `createClient` with individual packages: an architecture change, not done.
* The original 2.1 s LCP (throttled 4G, 4x CPU) was **not re measured**: no comparable environment here. Re run Lighthouse on the Vercel preview to compare.

## S7. Stripe API versions

* **Checked:** all functions pin `stripe@14.21.0`. Checkout uses `2025-03-31.basil`; the billing portal, webhook and account deletion use `2024-06-20`.
* **Intentional:** checkout keeps the version live before ZC 101; the account uses Stripe Managed Payments with automatic tax. The others only create portal sessions, verify signatures and cancel subscriptions, which behave the same on both.
* **Webhook compatibility:** the event shape comes from the webhook endpoint's API version in the Stripe dashboard, not from code. The handler reads only fields common to both versions; new tests cover both shapes.
* **Change:** versions moved into `supabase/functions/_shared/stripeConfig.ts` with the reasoning. Same values, so no behaviour change.
* **Recommended strategy:** keep as is. When aligning, move everything to the checkout version in one change, test in Stripe test mode (checkout, portal, cancel, webhook), then deploy.
* **Manual check (Stripe dashboard):** Developers → Webhooks → the `stripe-webhook` endpoint → note its API version in the release checklist.

## S8. CORS

| Function | Called from | CORS now |
|---|---|---|
| `zero`, `parse-payslip`, `create-checkout`, `billing-portal`, `delete-account` | browser (`supabase.functions.invoke`) | allowlist via `serveBrowser` |
| `stripe-webhook` | Stripe servers | none in the repo (previously `*` through the shared `json` helper). **Not being redeployed**: Stripe ignores CORS, so there is no concrete reason; it changes when it is next deployed for another reason |
| `send-reminders` | pg_cron | none, and **not touched or redeployed** (its rollout is separate: `docs/release/reminders-rollout.md`) |

### Production domains (checked 10 Oct 2026, read only)

| Origin | Evidence | Status | In allowlist |
|---|---|---|---|
| `https://www.zerocontract.io` | The only site in the `Referer` of production API and Auth requests across three daily windows (3 to 4, 8 to 9 and 9 to 10 Oct). Serves the app | **Verified, in use** | yes |
| `https://zerocontract.io` | Fetching it returns the app's page directly (title "Zero Contract"), not a cross host redirect. Default `APP_URL`, so Stripe returns users here | **Verified, serves the app**; no API calls seen from it | yes |
| `https://zero-contract-…-balooo.vercel.app` | Preview URL format from Vercel's PR comments | **Verified format** | yes (pattern) |
| `http://localhost:5173`, `http://localhost:4173` | Vite dev and preview | development | yes |
| `https://zero-contract.vercel.app` | Only the GitHub repo homepage field; could not be fetched from here; no requests seen from it | **Unverified** | no |

Production request logs do not record the `Origin` header for edge functions, so the list comes from `Referer` on API and Auth requests. The default allowlist needed no change.

**If `zero-contract.vercel.app` (or any other domain) is a real alias people use:** confirm in Vercel → Project → Settings → Domains. Then either add it to `DEFAULT_ALLOWED_ORIGINS` in `_shared/cors.ts` (PR), or set the secret `CORS_ALLOWED_ORIGINS` to the full comma separated list, including both zerocontract.io origins.

### Behaviour

* **From an allowed origin:** responses carry `Access-Control-Allow-Origin` set to that exact origin, with the same allowed headers as before (`authorization, x-client-info, apikey, content-type`, which are what supabase-js sends).
* **From any other origin:** no allow header, so the browser blocks the page from reading the response.
* **Preflights:**
  * if the request reaches the function, allowed origins get 204 and others 403;
  * production logs show no OPTIONS requests reaching the functions, so Supabase's gateway may answer preflights itself;
  * either way the safeguard holds: the allow header on the real response only ever matches an allowed origin.
* Requests without `Origin` (servers, curl) work as before.
* **CORS is not authentication:**
  * every browser function verifies the user's token in code (401 otherwise) and has JWT verification on at the gateway;
  * payslip checks Zero+ on the server and checkout refuses existing subscribers;
  * the billing portal reads the Stripe customer from server owned data;
  * delete account deletes only the token owner.
* **Rollback:** redeploy the function by name from `fbf45b3` (that commit matches the currently deployed source of all five, byte for byte), or add a missing origin via `CORS_ALLOWED_ORIGINS`.

## S9. Branch protection

* **Checked:** `GET /repos/…/branches/main/protection` and `/rulesets` both return 403: "Upgrade to GitHub Pro or make this repository public to enable this feature." The repo is private and owned by a personal account.
* **Options:** GitHub Pro for the account, or keep the repo private without protection.
* **Minimum protection once available** (Settings → Branches → Add rule for `main`, or Rules → Rulesets):
  1. Require a pull request before merging.
  2. Require the status check **`test-and-build`** (from `.github/workflows/ci.yml`) to pass, and the branch to be up to date.
  3. Block force pushes and branch deletion.
  4. Optional: include administrators.
* Until then: merge only through PRs with a green `test-and-build`, as now.

## Error monitoring

* **Today:**
  * client crashes are caught by `ErrorBoundary` and written to the browser console only, so nobody sees them;
  * edge function failures are written with `console.error` and are visible in Supabase → Edge Functions → Logs, with no alerts;
  * build failures are emailed by GitHub (CI) and Vercel;
  * unhandled promise rejections are not captured.
* **Options, awaiting approval (nothing installed):**
  1. **No new service:** a weekly look at Supabase function logs (filter `error`) and Vercel's deployment notifications. Free, manual.
  2. **Self hosted:** a small `client_errors` table and a rate limited `report-error` Edge Function. `ErrorBoundary` and a global `unhandledrejection` handler would send the error name, a message capped and scrubbed of emails, tokens and numbers, the screen and the app version. Needs a migration and a deploy.
  3. **Sentry (free tier):** client and Edge Functions, with alerts. A third party processor, so the privacy policy needs updating. Payslip text, tokens and emails must be stripped in `beforeSend`.
* Whatever is chosen: never send passwords, tokens, keys, payment data or payslip contents.

## Safe deployment procedure

Each step needs the owner's explicit approval. Stop at the first failure and roll that step back.

### 0. Before anything

1. PR #65 is green (`test-and-build`, Vercel preview).
2. Production domains confirmed in Vercel → Domains match the table in S8. If there is another domain, add it first (S8).
3. Supabase advisor still shows the two `email_exists` warnings. Deployed versions are zero 7, parse-payslip 4, create-checkout 6, billing-portal 3, delete-account 1 (all identical to `fbf45b3`).

### 1. Merge PR #65 (frontend: S2 login, S3 headers, S6 code splitting)

Vercel deploys `main` to production. Nothing else changes: no database, no functions.

Smoke test on production:
1. `curl -sI https://www.zerocontract.io` shows `strict-transport-security`, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy`, `permissions-policy` and `content-security-policy-report-only`.
2. A wrong password for a real account and an unknown email both show "Email or password is incorrect. Try again, or reset your password below."
3. Real sign in works; Home, Work, Money (and Travel), Zero and Profile all open.
4. Add a shift with an address: Maps autocomplete suggests addresses.
5. Installed app: go offline, add a shift: "saved on this device".
6. Zero+ upgrade opens Stripe Checkout (stop on the Stripe page).

Rollback: Vercel → Deployments → previous production deployment → Instant Rollback (or revert the merge commit).

### 2. Deploy the five browser functions, one at a time, by name (S8)

Order: `zero`, `parse-payslip`, `billing-portal`, `create-checkout`, `delete-account`. From the merged `main`, with JWT verification **on** (the default; never `--no-verify-jwt`):

```
supabase functions deploy zero --project-ref jsvpkkvlnixehpixkkhs
```

After each one:
1. Allowed preflight: `curl -si -X OPTIONS https://jsvpkkvlnixehpixkkhs.supabase.co/functions/v1/<name> -H "Origin: https://www.zerocontract.io" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: authorization,apikey,content-type,x-client-info"` returns 204 or 200 with `access-control-allow-origin: https://www.zerocontract.io`.
2. Same with `-H "Origin: https://evil.example"`: no `access-control-allow-origin` header.
3. `curl -si -X POST https://jsvpkkvlnixehpixkkhs.supabase.co/functions/v1/<name> -H "Content-Type: application/json" -d '{}'` returns 401.
4. In the app:
   * zero: ask Zero a question;
   * parse-payslip: Zero+ account checks a payslip, or a free account sees the Zero+ prompt;
   * billing-portal: "Manage billing" opens Stripe;
   * create-checkout: upgrade opens Checkout;
   * delete-account: the dialog's Continue step only. **Do not** delete a real account; use the test account if testing fully.

Rollback for a function: `git checkout fbf45b3 -- supabase/functions` in a scratch checkout and `supabase functions deploy <name>` from there.

**Never** run `supabase functions deploy` without a function name: it redeploys every function, including `send-reminders` and `stripe-webhook`.

### 3. Apply the S2 migration

```
supabase link --project-ref jsvpkkvlnixehpixkkhs
supabase migration list        # local and remote identical except 20261010060000 (local only)
supabase db push --dry-run     # must list only 20261010060000_s2_revoke_email_exists.sql
supabase db push
```

Use the CLI so the version recorded in production matches the file name (`20261010060000`). Applying the SQL any other way records a different version and reintroduces the S4 mismatch; if that happens, rename the file to the recorded version.

Verify:
1. `select has_function_privilege('anon','public.email_exists(text)','execute'), has_function_privilege('authenticated','public.email_exists(text)','execute'), has_function_privilege('service_role','public.email_exists(text)','execute');` returns false, false, true.
2. The advisor no longer lists `email_exists`.
3. Sign in, sign up and password reset still work.

Rollback: run `supabase/rollbacks/20261010060000_s2_revoke_email_exists.down.sql` in the SQL editor.

### Not part of this release

* `stripe-webhook`: no redeploy.
* `send-reminders`: no change and no redeploy (its rollout must happen first, separately).
* CSP enforcement: a later PR after report only messages are clean.
* pg_net move (S5), leaked password protection (S1, Pro plan), branch protection (S9, GitHub Pro), error monitoring: decisions, not in this release.
