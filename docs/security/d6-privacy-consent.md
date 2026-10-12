# D6: server side privacy consent record

**Status: APPLIED IN PRODUCTION (12 Oct 2026).** Migration `supabase/migrations/20261012140000_d6_privacy_consents.sql` is recorded in production as version `20261012140000`. The deployment and post-deployment checks below were performed after explicit owner approval.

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

**How Supabase Auth writes a new account** (diagnostic from the local check, run 3). In one transaction it:
1. inserts `auth.users` with the sign up details (user metadata) and app metadata `provider`/`providers`;
2. inserts the account's `auth.identities` row (`provider` = `email`, `google`, ...);
3. **updates** `auth.users` several times; any extra `app_metadata` passed to `admin.createUser` (such as `consent_source`) first appears in these updates.

So `consent_source` only exists at commit, which is why the first version recorded an admin created account as `signup`. The record is therefore taken at commit, and the provider is read from `auth.identities`, where it is always explicit. (An earlier note here said the first version would have refused Google sign ups because the provider was missing at insert time. The diagnostic shows the provider *is* present at insert for email accounts and nothing was observed for Google, so that claim is withdrawn.)

Two triggers on `auth.identities`:

* **Check** (`on_auth_identity_created_check_consent`, AFTER INSERT, immediate). When an account is created with an email identity, `raw_user_meta_data.privacy_consent` must be JSON `true` and `privacy_policy_version` supported. Otherwise it raises: the transaction rolls back, Supabase Auth answers "Database error saving new user", and **no account, identity, profile or record exists**. It runs before Auth sends the confirmation email, so no email goes out.
* **Record** (`on_auth_identity_created_record_consent`, constraint trigger, DEFERRABLE INITIALLY DEFERRED, so it runs at commit). Reads the finished account, checks again, and inserts the row: `source = 'admin_attested'` only if `raw_app_meta_data.consent_source = 'admin_attested'` at commit (app metadata can only be set with the service role key), otherwise `signup`.
* **"Account created"** means the email identity is the user's only identity. Linking an email identity to an existing Google account is not checked and gets no record (D9).
* Google and other providers: not blocked, no record (D9).
* Email confirmation, resend and repeat sign ups don't insert identities, so they never touch the record. Later edits to user metadata change nothing.

### Permissions (D10, D12)

* RLS on, no policies.
* `anon`, `authenticated`: no privileges at all.
* `service_role`: SELECT only. Supabase's default privileges would grant everything to all three API roles; the migration revokes that and its final check fails if the grants differ.
* Trigger `privacy_consents_immutable`: UPDATE and DELETE refused for every role. The exception is the delete made by the foreign key cascade when the account is deleted: Postgres runs it from inside the `auth.users` delete's own trigger, so it arrives nested (`pg_trigger_depth() > 1`); a direct DELETE never is. This needs no read of `auth.users`. (The first version looked the user up. That turned out not to be the cause of the local "deletion" failure, which was a test artefact, but the nested check is simpler, needs no extra privileges and is covered by the same tests.) No API role has DELETE at all, so only the owner could nest a delete, and the owner can bypass the trigger anyway. `privacy_consents_no_truncate`: TRUNCATE refused.
* `private` schema (not exposed by the API). `check_signup_consent`, `record_signup_consent`, `assert_signup_consent` and `is_first_identity` are executable by no API role. `my_consent_recorded_at()` returns only the caller's own time (`auth.uid()`), used by the profile trigger.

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

`tests/db/privacyConsent.test.js`, 39 tests. Supabase Auth is simulated in the order the local diagnostic showed, as `supabase_auth_admin` in one transaction (user with provider, then identity, then an update adding extra app metadata):

* **Sign ups:** valid sign up; profile takes the server time; confirmation and metadata edits change nothing; Google with app metadata arriving after the identity (not blocked, no record); admin attested even though app metadata arrives after the insert (local failure 1); refusal without details; no self claimed admin attested; linking an email identity to a Google account (no check, no record).
* **Refusals:** an invalid sign up fails at the identity insert, before Auth goes on; consent removed before commit fails at commit; nine invalid consent/version cases each leave no account, profile or record; no metadata at all.
* **Access:** `anon` and `authenticated` refused everything; `service_role` read only; owner update, delete and truncate refused; the four functions not callable by API roles; the lookup is limited to the caller.
* **Account deletion:** removes user, profile, shifts and record, other accounts untouched; legacy accounts delete; **mutation check: without the cascade exemption, deletion fails**; deletion works with a non superuser table owner that can't read `auth` at all.
* **Profiles:** consent frozen for users and `service_role`, while other fields and billing protection keep working; existing profiles unchanged with no invented rows.
* **Rollback:** Stage A; recovery; full rollback; re-apply; double apply fails as a whole; the self check rejects wrong grants.
* **Sync:** the local check files stay in sync with the harness.

`tests/client/signup.test.jsx` checks the app's `PRIVACY_POLICY_VERSION` is accepted by the migration.

### Local Supabase (real Auth server, Docker)

| Date | Result | Notes |
|---|---|---|
| 12 Oct 2026 (owner) | 16 passed, 2 failed (first version) | Admin attested recorded as `signup` (app metadata written after the insert). Account deletion failed through the Auth API with an empty error (`{}`). Both led to this version: triggers moved to `auth.identities`, the record taken at commit, deletion exemption without an `auth.users` read, and real errors and log lines in the script. The Google check in that run inserted the provider at insert time, which real Auth doesn't do; it's now simulated in Auth's order. |
| 12 Oct 2026 (owner) | 26 passed, 1 failed (identities version) | Admin attested, Stage A, full rollback and re-apply pass. The direct SQL deletion probe as `supabase_auth_admin` passed, and `deleteUser` itself succeeded; the failure was the **next** call, `listUsers` (`AuthRetryableFetchError`, status 500, body `{}`). Cause: the script's own simulated Google user was inserted with the `auth.users` token columns (`confirmation_token`, `recovery_token`, `email_change`, `email_change_token_new`) left NULL. Their default is NULL, but Auth always writes `''` (no production user has a NULL there), and Auth fails to load a user list containing a NULL. Run 1's "deletion" failure was most likely the same artefact. Fixed in the script: the simulated row sets those columns to `''`; a separate check confirms Auth can still list users; deletion is verified by reading the database plus `getUserById` for that one user. **No migration change.** |
| 12 Oct 2026 (owner) | **28 passed, 0 failed** (identities version, script fix) | All checks pass against the real Auth server, including admin attested, deletion through the Auth API (user, identity, profile and consent removed, verified in the database), "Auth can still list users", Stage A, recovery, export, full rollback and re-apply. Diagnostic: provider present at insert; `consent_source` appears only in a later update (line 13), after the identity insert. Only noise: a Node deprecation warning about `shell: true` (needed to run `npx` on Windows; harmless). |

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
4. It applies `scripts/d6-local/baseline.sql`, the production migrations and D6 to the local database, then:
   * prints a **diagnostic**: the order in which the real Auth server writes users, identities and app metadata for a sign up and an admin created account (temporary logging triggers, keys only);
   * checks through the real Auth server: valid sign up and record; five invalid sign ups refused with no account; profile consent protection; the user can't read or write the table; `service_role` read only; owner refused by the trigger; admin attested account and refusal without details;
   * Google user, simulated at database level as the Auth role in Auth's real order (OAuth can't run locally);
   * account deletion: a direct SQL probe as the Auth role (rolled back), then the Auth admin API; user, profile, identity and record removed;
   * Stage A and recovery; export; full rollback; re-apply.

   Failed API calls show name, status, code and message, plus matching error lines from the local Auth and database logs (emails, tokens and keys redacted).
5. Send `d6-local-results.txt` (written in the repo folder; don't commit it). Then `npx supabase@2 stop` in the empty folder.

## Production application and verification

**Applied 12 Oct 2026** after owner approval.

### Pre-apply checks

* D11: a real production signup was inspected read only. Its user metadata contained `privacy_consent: true` and `privacy_policy_version: "2026-10"`; email confirmation and profile fields (including Scotland tax region) were verified.
* D13: local Supabase/Auth verification completed with **28 passed, 0 failed**.
* `npx supabase db push --dry-run` listed only `20261012140000_d6_privacy_consents.sql`.

### Post-apply checks (read only)

All seven checks passed:

1. Migration version `20261012140000` is recorded in production as `d6_privacy_consents`.
2. Both `auth.identities` consent triggers exist and are enabled: immediate validation and deferred record creation.
3. `public.profiles.protect_privacy_consent` exists and is enabled.
4. RLS is enabled on `public.privacy_consents`, with zero policies; immutability and no-TRUNCATE triggers are enabled.
5. `anon` and `authenticated` have no table privileges; `service_role` has SELECT only. API roles cannot execute the consent trigger functions.
6. `public.privacy_consents` was empty immediately after applying the migration.
7. The 20 existing profiles were unchanged: the before/after consent fingerprint was identical (`1684284aa7d9a6dbc6b8c447cdf8a72d`).

### Live production behaviour

* A fresh email signup with valid consent succeeded after email confirmation.
* Read-only verification found exactly one `2026-10` row for the test account, with `accepted = true`, `source = 'signup'`, and a database-generated `recorded_at`. The profile consent fields matched the record's timestamp.
* The test account was then deleted through the app's normal account deletion flow. Read-only verification confirmed its Auth user, identity, profile, and consent row were all gone.
* The separate unconfirmed account referenced as `14eb85fc` remains untouched. It still has its one consent row and has not signed in. It was not used for the successful live test and was not deleted.
* The deletion check found no database errors in the observed window. The corresponding Auth deletion log entry was not available at the time and remains unverified; database state was used as the evidence.

### Current status

D6 is applied and the reported schema, permissions, existing-profile preservation, signup recording, and account-deletion cascade checks passed. The unconfirmed account above remains separate and untouched.
## Rollback

`supabase db push` **does not** run anything in `supabase/rollbacks`. It only applies migration files production hasn't recorded. A rollback is run deliberately, in one of the two ways below, with the owner's approval.

### Levels

* **Stage A** (`20261012140000_d6_privacy_consents.stage_a.down.sql`): drops only the two `auth.identities` triggers. Sign ups behave as before D6 immediately (new accounts get no record while it's off). Records stay, still immutable, still deleted with the account; profile consent stays protected. Use when sign ups fail because of D6.
* **Recovery after Stage A**: re-create both triggers:
  ```sql
  create trigger on_auth_identity_created_check_consent after insert on auth.identities
    for each row execute function private.check_signup_consent();
  create constraint trigger on_auth_identity_created_record_consent after insert on auth.identities
    deferrable initially deferred for each row execute function private.record_signup_consent();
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

Read only checks: list triggers on `auth.identities` and `profiles`; whether `public.privacy_consents` exists; one test sign up.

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
