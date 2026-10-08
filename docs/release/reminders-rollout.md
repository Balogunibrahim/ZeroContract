# send-reminders rollout (audit blocker B1)

None of this has been run against production. Follow the steps in this order when you're ready. Doing it in this order means no reminder run is missed: the live function ignores the new header, so the header can be added before the new version is deployed.

## What changes

* The function is now in the repo: `supabase/functions/send-reminders` (wiring) and `supabase/functions/_shared/reminders.ts` (logic, tested).
* Every request must send the header `x-cron-secret`, matching the function secret `REMINDERS_CRON_SECRET` (at least 32 characters). This is checked with a constant time comparison.
* Anything else gets `401` (or `405` for a non POST) before any database or push work.
* The response is now only `{ ok, sent, owedSent }`. The old response included a log with user ids and push subscription ids.
* Errors return `{ ok: false, error: "reminders_failed" }` with no detail. Function logs carry counts and status codes only, never ids.
* Reminder timing, text and the sent flags are unchanged.
* The service client now comes from `_shared/supabase.ts`, which is pinned to supabase-js 2.45.0. The old version used the unpinned `jsr:@supabase/supabase-js@2`.

## Steps

**1. Make a strong secret** on your machine, and keep it out of the repo and chat:

```sh
openssl rand -base64 48
```

**2. Give it to the function:**

```sh
supabase secrets set REMINDERS_CRON_SECRET='<the secret>' --project-ref jsvpkkvlnixehpixkkhs
```

**3. Store the same secret in Vault**, so the cron job reads it instead of keeping it in its own text. Run this in the SQL editor:

```sql
select vault.create_secret('<the secret>', 'reminders_cron_secret', 'send-reminders cron header');
```

**4. Make the cron job send the header.** Run this in the SQL editor. It replaces the job with the same name and schedule:

```sql
select cron.schedule(
  'send-shift-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://jsvpkkvlnixehpixkkhs.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

This drops the old `Authorization: Bearer …` header from the job. The function no longer uses it, and the token no longer sits in the job's text.

**5. Deploy the function.** It keeps JWT verification off because the caller is the database; the secret replaces it:

```sh
supabase functions deploy send-reminders --no-verify-jwt --project-ref jsvpkkvlnixehpixkkhs
```

## Check it worked

1. A request without the secret is refused:

   ```sh
   curl -i -X POST https://jsvpkkvlnixehpixkkhs.supabase.co/functions/v1/send-reminders
   ```

   Expect `401` and `{"ok":false,"error":"unauthorised"}`.

2. The scheduled runs succeed. In the SQL editor, run:

   ```sql
   select status, return_message, start_time from cron.job_run_details
   where jobid = (select jobid from cron.job where jobname = 'send-shift-reminders')
   order by start_time desc limit 5;
   ```

   Then check that the Edge Function logs show `send-reminders: done, sent N (owed M)` every 15 minutes.

## Roll back

If the new version misbehaves:

1. Deploy the saved previous version, `supabase/rollbacks/send-reminders-v8/index.ts`. Copy it into `supabase/functions/send-reminders/index.ts` on a branch, then deploy with `--no-verify-jwt`.
2. The cron header can stay; the old version ignores it.

That restores the open endpoint, so only use it as a temporary measure.
