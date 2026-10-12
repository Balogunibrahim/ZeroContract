# D6: server side privacy consent record

**Status: NOT APPLIED.** Migration `supabase/migrations/20261012140000_d6_privacy_consents.sql`. Production changes need the owner's explicit APPLY after the checks in "Before APPLY".

## Why

Before D6, `profiles.privacy_consent` and `privacy_consent_at` are written by the browser when the profile is created (browser clock, often after email confirmation). Signed in users hold INSERT and UPDATE on every `profiles` column; only app code stops them changing consent. Google users get `privacy_consent = true` from a notice line, not a tick box.

## Design

### Table

`public.privacy_consents`, one row per account and policy version (D7):

| Column | Purpose | Constraint |
|---|---|---|
| `user_id` | whose consent | FK `auth.users`, `on delete cascade` (D8) |
| `policy_version` | which policy text | supported versions only (`'2026-10'`) |
| `accepted` | consent given | always `true` (no "declined" rows) |
| `source` | how it was captured | `'signup'` or `'admin_attested'` |
| `recorded_at` | when the server recorded it | `default now()`, database clock |

Primary key `(user_id, policy_version)`: a future policy version can add a row without a schema change. No IP address, user agent or email is stored.

### Recording

A trigger on `auth.users` (`on_auth_user_created_record_consent`, AFTER INSERT) runs `private.record_signup_consent()`. It fires when Supabase Auth creates the account, which for an email sign up is the sign up request itself.

* Email accounts: `raw_user_meta_data.privacy_consent` must be JSON `true` and `privacy_policy_version` must be supported. Otherwise it raises, the `auth.users` insert is rolled back, Supabase Auth answers "Database error saving new user", and **no account, profile or record exists**. The app shows its generic sign up failure; the app itself never sends a sign up without consent.
* `source` is `'admin_attested'` only when `raw_app_meta_data.consent_source = 'admin_attested'`. App metadata can only be set with the service role key, never by a sign up.
* Google and other providers: not blocked, no record (D9). Their flow doesn't capture consent.
* Email confirmation, resend and repeat sign ups are not inserts, so they never touch the record. Later edits to user metadata change nothing.

### Permissions (D10, D12)

* RLS on, no policies.
* `anon`, `authenticated`: no privileges at all.
* `service_role`: SELECT only. Supabase's default privileges would grant everything to all three API roles; the migration revokes that and its final check fails if the grants differ.
* Trigger `privacy_consents_immutable`: UPDATE and DELETE refused for every role, except a delete cascaded from deleting the account (the `auth.users` row is already gone). `privacy_consents_no_truncate`: TRUNCATE refused.
* `private` schema (not exposed by the API). `record_signup_consent` is executable by no API role. `my_consent_recorded_at()` returns only the caller's own time (`auth.uid()`), used by the profile trigger.

### Profiles

Trigger `protect_privacy_consent` (BEFORE INSERT or UPDATE, for `anon`, `authenticated`, `service_role`):

* insert: ignores whatever the client sent; sets `privacy_consent`/`privacy_consent_at` from the account's record (`false`/null when there is none, e.g. Google);
* update: puts the old values back. Every other column updates normally; billing protection is unchanged.

The app still sends the two fields so behaviour is identical before APPLY; after APPLY the database ignores them. Removing them from `profileService.newProfileRow` is a follow up after APPLY.

### Existing accounts

No consent rows are created for existing accounts: a new row would suggest consent was captured at a time it wasn't. Existing profile values are left exactly as they are, frozen from APPLY on, and the column comments mark them as "written by the app, not server verified". Verified consent for existing users would need a separate re-consent feature (`source` value added then).

## What the record proves, and what it doesn't

* Proves: the request that created this account carried an explicit `privacy_consent = true` for policy version X, recorded by the database at time T.
* Does not prove: that a person ticked the box (a script can call the API with the flag), that they read the policy, or the exact moment of ticking (T is when the server received the request; seconds later in the normal flow).

**Not tamper proof.** Protected against the app, both API keys (including `service_role`) and users. The database owner (`postgres`: the dashboard SQL Editor, the database password, migrations) and Supabase platform administrators can still disable triggers, change rows or drop the table.

## Admin created email accounts (trusted process, D9)

1. Get the person's consent outside the app, for example a written email reply agreeing to privacy policy version `2026-10`. Keep that evidence outside the database.
2. Create the account with a one off script using the service role key (never from a browser):
   ```js
   await supabase.auth.admin.createUser({
     email, email_confirm: true,
     user_metadata: { privacy_consent: true, privacy_policy_version: "2026-10" },
     app_metadata: { consent_source: "admin_attested" },
   });
   ```
3. The database records `source = 'admin_attested'` with the creation time.

Limitations: the record shows an administrator stated consent was given, not that the person ticked anything; the time is account creation, not consent; it depends on the administrator's honesty. Do not use the dashboard "Invite user" for these accounts (it can carry user metadata but not `consent_source`, so it would be recorded as `signup`). "Add user" without the consent details is refused by design.

## Evidence

### PGlite (in this repo, runs in CI)

`tests/db/privacyConsent.test.js`, 34 tests: valid sign up; profile takes the server time; confirmation and metadata edits change nothing; Google; admin attested and refused without details; a sign up can't claim admin attested; nine invalid consent/version cases each leave no account, profile or record; no metadata; `anon` and `authenticated` refused everything; `service_role` read only; owner update/delete/truncate refused; functions not callable, lookup limited to the caller; account deletion removes user, profile, shifts and record, other accounts untouched; legacy accounts delete; **mutation check: without the cascade exemption, account deletion fails**; profile consent frozen for users and `service_role` with other fields and billing protection working; existing profiles unchanged with no invented rows; Stage A; recovery; full rollback; re-apply; double apply fails as a whole; the migration's self check rejects wrong grants; local check files stay in sync. Plus `tests/client/signup.test.jsx`: the app's `PRIVACY_POLICY_VERSION` is accepted by the migration.

Simulated: Supabase Auth is modelled by inserting/deleting `auth.users` as `supabase_auth_admin`. Not covered here: the real Auth server and Supabase's own ownership of `auth.users`. That is what the local check is for.

### Local Supabase (real Auth server, Docker)

**Not run yet.** The development workspace used for this PR cannot pull container images (Docker Hub, AWS ECR and GitHub registries are blocked by its network allowlist), so it must be run on a machine with Docker. Results go below.

| Date | Result | By |
|---|---|---|
| | | |

## Local Supabase check

Runs only against a local stack; the script refuses any non local API URL.

1. Install and start Docker Desktop.
2. In an **empty folder outside the repo** (so the repo's migrations aren't applied automatically):
   ```
   npx supabase@2 init
   npx supabase@2 start
   ```
   Local email confirmation is off by default; keep it off for this check.
3. From the repo folder:
   ```
   node scripts/d6-local/verify.mjs <path to that empty folder>
   ```
4. It applies `scripts/d6-local/baseline.sql`, the production migrations and D6 to the local database, then checks through the real Auth server: valid sign up and record; five invalid sign ups refused with no account; profile consent protection; user can't read or write the table; `service_role` read only; owner refused by the trigger; admin attested account and refusal without details; Google user (simulated at database level as the Auth role, since OAuth can't run locally); account deletion removes user, profile and record; Stage A and recovery; export; full rollback; re-apply.
5. Send `d6-local-results.txt` (written in the repo folder; don't commit it). Then `npx supabase@2 stop` in the empty folder.

## Before APPLY

1. D11: at least a day after PR 73, verify a real production sign up sends `privacy_consent` and `privacy_policy_version` (read only check of the newest account's metadata).
2. D13: local Supabase check passes, results recorded above.
3. Owner runs `npx supabase db push --dry-run` and confirms only `20261012140000_d6_privacy_consents` would be applied.
4. Owner says APPLY, then runs `npx supabase db push`.
5. Read only checks: the two triggers exist; `has_table_privilege` matches the permissions above; `select count(*) from public.privacy_consents` is 0; profiles unchanged.
6. Live: one sign up with a new test address gives one record; Home greets by first name; account deletion of that test account removes the record.
7. Move the migration from `PENDING` to `PRODUCTION_HISTORY` in `tests/db/migrationHistory.test.js` and update its header to APPLIED.

## Rollback

`supabase db push` **does not** run anything in `supabase/rollbacks`. It only applies migration files production hasn't recorded. A rollback is run deliberately, in one of the two ways below, with the owner's approval.

### Levels

* **Stage A** (`20261012140000_d6_privacy_consents.stage_a.down.sql`): drops only the `auth.users` trigger. Sign ups behave as before D6 immediately. Records stay, still immutable, still deleted with the account; profile consent stays protected. Use when sign ups fail because of D6.
* **Recovery after Stage A**: re-create the trigger:
  ```sql
  create trigger on_auth_user_created_record_consent after insert on auth.users
    for each row execute function private.record_signup_consent();
  ```
* **Full** (`20261012140000_d6_privacy_consents.down.sql`): removes D6. **Dropping the table deletes every consent record; export first** (below). Profiles and all other data stay; the app writes profile consent itself again.

All three were exercised in PGlite (and are part of the local check): sign ups work after Stage A, enforcement returns after recovery, full rollback leaves other data intact, and D6 can be applied again.

### How to run it

**Normal route (preferred).** Add a new forward migration whose contents are the chosen rollback file (it uses `if exists`, so it is safe to run once), e.g. `supabase/migrations/<new timestamp>_d6_revert_stage_a.sql`. Review it in a PR, then the owner runs `npx supabase db push`. History stays consistent automatically.

**Emergency route** (sign ups failing, no time for a PR):

1. Owner runs Stage A directly with the owner credentials:
   `psql "$DATABASE_URL" -f supabase/rollbacks/20261012140000_d6_privacy_consents.stage_a.down.sql` (or pastes it into the SQL Editor).
2. Production schema now differs from the repo. Reconcile within a day:
   * add `supabase/migrations/<new timestamp>_d6_revert_stage_a.sql` with the same statement (idempotent), via a PR;
   * then either run `npx supabase db push` (the statement is a no op because the trigger is already gone; simplest), or record it without running: `npx supabase migration repair --status applied <new timestamp>`;
   * add the new version to `PRODUCTION_HISTORY` in `tests/db/migrationHistory.test.js`.
3. Same pattern for an emergency full rollback (export first).

### Re-applying after a rollback

`20261012140000` stays recorded in `supabase_migrations.schema_migrations`, so `db push` won't run it again. Re-applying needs a new migration version: after Stage A, one with only the recovery statement; after a full rollback, a copy of the D6 migration under a new timestamp.

### After any rollback

Read only checks: list triggers on `auth.users` and `profiles`; whether `public.privacy_consents` exists; one test sign up.

## Export before a full rollback

Required before running the full rollback, because dropping the table deletes the records.

```
psql "$DATABASE_URL" -c "\copy (select user_id, policy_version, accepted, source, recorded_at from public.privacy_consents order by recorded_at) to 'privacy_consents_YYYYMMDD.csv' csv header"
```

* `DATABASE_URL` is the owner connection string: a secret, never committed, never pasted in chat.
* Check the row count matches `select count(*) from public.privacy_consents` before dropping anything.
* **Secure storage**: encrypt the file straight away (AES 256, e.g. an encrypted disk image or an encrypted archive with a strong password kept in a password manager). Never store it in the repo, email, chat, or a shared drive.
* **Restricted access**: the owner only. Record who exported it, when, and why, next to the file.
* **Retention**: keep it only while needed to restore or evidence consent (owner to set the period; recommendation: delete once D6 is re-applied and the records are restored, or after 12 months at most). If an exported user deletes their account in the meantime, delete their row from the export too, matching the deletion promise.
* Restoring from an export is an owner operation (direct SQL with the triggers' rules in mind) and should be its own reviewed task.
