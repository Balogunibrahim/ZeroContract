# ZC 111 Storage security audit

Audited 7 October 2026 against the live project (jsvpkkvlnixehpixkkhs). Read only.

## Result

No payslip files are stored anywhere, so no bucket or URL can expose one.

| Check | Result |
|---|---|
| Storage buckets | None |
| Stored objects | None |
| Storage policies | None. RLS is on for `storage.objects` and `storage.buckets`, so with no policies every client request is denied |
| Storage code in the app or edge functions | None (no uploads, public URLs or signed URLs) |
| Storage in migrations | None |

## How a payslip is handled

1. The user picks a PDF (Zero+ only). The app checks the type and size, then sends it base64 encoded to `parse-payslip` with the user's session.
2. `parse-payslip` checks the session and Zero+ on the server, checks the bytes are a real PDF, extracts the text in memory and sends up to 6,000 characters to the AI model to read the figures.
3. Only the sanitised figures come back, marked `Cache-Control: no-store`. The PDF and its text are not written to the database, storage or logs. Error logs carry only the error message.
4. The figures and the check result stay in memory on the device and are gone when the app closes. The service worker caches pages only, never API or function responses.

## Automated guards

`tests/security/storage.test.js` fails if:

1. any code starts using Supabase Storage, uploads, public URLs or signed URLs
2. a migration creates a bucket or storage policy
3. `parse-payslip` writes to the database, calls RPCs or uses the service role
4. `parse-payslip` logs the PDF, its text or the figures
5. a payslip reply skips `no-store`
6. the service worker starts caching API or function responses
7. payslip results are saved to browser storage

Each guard was checked by making the change it guards against and seeing the test fail.

## Findings

1. **Payslip text is sent to the AI provider (OpenAI) to read the figures**, and Zero's chat context goes there too. This is needed for the feature and nothing is stored by the app, but the privacy policy currently says data is shared only with Supabase. It should also name OpenAI (payslip reading and Zero) and Stripe (billing). Legal text, so not changed here.
2. **`zc_pending_profile` in session storage** holds the name, profession and tax region typed at sign up until the profile is created, then is removed. Not payslip data; low risk.
3. **Default table grants on the storage schema** give `anon` and `authenticated` table access, as Supabase sets up. Harmless while there are no policies.

## If payslip storage is ever added

Use a private bucket and owner scoped policies, never a public bucket or `getPublicUrl`. Serve files only through short lived signed URLs. Template:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payslips', 'payslips', false, 9437184, array['application/pdf']);

create policy "Owners read their payslips" on storage.objects for select to authenticated
  using (bucket_id = 'payslips' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners upload their payslips" on storage.objects for insert to authenticated
  with check (bucket_id = 'payslips' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners delete their payslips" on storage.objects for delete to authenticated
  using (bucket_id = 'payslips' and (storage.foldername(name))[1] = (select auth.uid())::text);
```

Files go under `<user id>/...`. The guard tests will fail until they are updated for this, which forces a review.

## Offline shifts (ZC 121)

Shifts created without a connection are kept in IndexedDB (database `zc-offline`, store `pendingShifts`) until they upload.

* Only the shift form's own fields are written (`SHIFT_FIELDS` in `src/lib/offline/pendingShifts.js`); anything else is dropped before storing.
* Never stored there: payslips or payslip results, Zero conversations, payment details, auth tokens or passwords.
* The local copy is deleted when the shift uploads, and every pending shift on the device is deleted on any sign out.
* Uploads use the normal shift insert as the signed in user, so RLS applies unchanged. Each pending shift carries its own uuid, so a retry can't create a duplicate (a repeat insert fails with 23505), and an existing shift is never overwritten.
* Guards: `tests/client/offlineShifts.test.js` (contents of IndexedDB after a full offline session, which code may use it, clearing on sign out) and `tests/db/offlineSync.test.js` (RLS on client id inserts).
