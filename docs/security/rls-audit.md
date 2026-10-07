# ZC 110 Supabase RLS audit

Audited 7 October 2026 against the live project (jsvpkkvlnixehpixkkhs).

## Result

User isolation holds. A signed in user can read and change only their own records. A signed out request sees and changes nothing. No data was exposed and nothing was changed during the audit (every live check ran in a transaction that was rolled back, and only counts were read).

## Tables

| Table | RLS | Who can read | Who can write |
|---|---|---|---|
| profiles | On | Owner (`auth.uid() = id`) | Owner insert and update. Billing keys in `settings` are stripped by the `protect_billing_settings` trigger (ZC 101). No delete. |
| shifts | On | Owner (`auth.uid() = user_id`) | Owner insert, update, delete |
| push_subscriptions | On | Owner | Owner, all operations, with check |
| subscriptions | On | Owner, `authenticated` only | Server only (no client grants) |
| zero_usage | On | Owner, `authenticated` only | Server only, through `consume_zero_question` |

## Functions

| Function | Security | Callable by | Notes |
|---|---|---|---|
| update_my_settings | Invoker | authenticated | Updates the caller's own row only; billing keys stripped |
| consume_zero_question | Definer | Server only | Revoked from anon and authenticated |
| protect_billing_settings | Trigger | n/a | Runs on profiles insert and update |
| email_exists | Definer | anon, authenticated | See finding 1 |

## Live verification (rolled back)

| Check | Result |
|---|---|
| Signed out: rows visible in shifts, profiles, push_subscriptions | 0, 0, 0 |
| Signed in stranger: rows visible in all five tables | 0 each |
| Signed in stranger: update or delete any shift, update any profile | 0 rows affected |
| User A: shifts visible | Own 26 of 26, other users 0 |
| User A: profiles visible | 1 (own) |
| User A: update or delete user B's shifts | 0 rows affected |
| User A: insert a shift as user B | Blocked (42501) |
| User A: move own shift to user B | Blocked (42501) |
| User A: create user B's profile | Blocked (42501) |
| User A: give themselves a subscription | Blocked (42501) |
| User A: call consume_zero_question | Blocked (42501) |

## Automated tests

`tests/db/rls.test.js` runs these cases in PGlite against a copy of the live policies, and again with the hardening migration applied: own data only on read, no writes to other users' shifts, profiles or push subscriptions, no reassigning a shift, no client writes to subscriptions or Zero usage, signed out requests blocked, and normal use of your own data still works. Weakening a policy makes the suite fail.

## Findings

1. **`email_exists` lets anyone check whether an email has an account.** It is used on the log in screen to tell "wrong password" apart from "no account". This is account enumeration: low risk, but it does reveal who uses the app. Options: keep it for the clearer log in message, or remove it and show one generic message. Needs a product decision; not changed.
2. **Policies on profiles, shifts and push_subscriptions apply to every role, and anon has table grants.** Not exploitable today, because `auth.uid()` is null when signed out. Fixed by the hardening migration below (defence in depth).
3. **Update policies rely on Postgres reusing USING as the check.** Correct today; the migration makes the check explicit so a later edit can't silently drop it.
4. **Leaked password protection is off** (Supabase Auth setting). Turn on in Authentication settings. Dashboard only.
5. **`pg_net` is installed in the public schema** (advisor warning). Low risk; moving it can break scheduled jobs that call it, so leave it unless the jobs are reviewed.

## Hardening migration (pending approval)

`supabase/migrations/20261007120000_zc110_rls_hardening.sql`, rollback in `supabase/rollbacks/`. It does not change what any signed in user can do. It is not applied to production until approved.
