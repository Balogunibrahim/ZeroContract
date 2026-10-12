-- D6 rollback, full: removes D6.
--
-- DROP TABLE DELETES EVERY CONSENT RECORD. Export them first (secure
-- storage, restricted access, retention): docs/security/d6-privacy-consent.md,
-- "Export before a full rollback". Profiles and all other tables are kept;
-- the app goes back to writing profile consent itself, as before D6.
--
-- `supabase db push` does NOT run files in supabase/rollbacks. Run this
-- deliberately; see the doc above for how and for the migration history.

begin;
drop trigger if exists on_auth_identity_created_check_consent on auth.identities;
drop trigger if exists on_auth_identity_created_record_consent on auth.identities;
drop trigger if exists protect_privacy_consent on public.profiles;
drop function if exists public.protect_privacy_consent();
drop function if exists private.record_signup_consent();
drop function if exists private.check_signup_consent();
drop function if exists private.is_first_identity(uuid, uuid);
drop function if exists private.assert_signup_consent(jsonb);
drop function if exists private.my_consent_recorded_at();
drop table if exists public.privacy_consents;
drop function if exists private.block_consent_changes();
drop function if exists private.block_consent_truncate();
drop schema if exists private;
comment on column public.profiles.privacy_consent is null;
comment on column public.profiles.privacy_consent_at is null;
commit;
