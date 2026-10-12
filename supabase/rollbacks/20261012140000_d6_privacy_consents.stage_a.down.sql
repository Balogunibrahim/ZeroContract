-- D6 rollback, Stage A (emergency): sign ups stop requiring consent.
--
-- Drops only the two auth.identities triggers. Sign ups behave as before D6
-- at once (new accounts get no consent record while it's off).
-- Existing consent records stay, still immutable, and still deleted with the
-- account. Profile consent columns stay protected.
--
-- `supabase db push` does NOT run files in supabase/rollbacks. Run this
-- deliberately; see docs/security/d6-privacy-consent.md, "Rollback", for
-- how, and for reconciling the migration history afterwards.
--
-- Recovery (enforcement back), after the cause is fixed:
--   create trigger on_auth_identity_created_check_consent
--     after insert on auth.identities
--     for each row execute function private.check_signup_consent();
--   create constraint trigger on_auth_identity_created_record_consent
--     after insert on auth.identities deferrable initially deferred
--     for each row execute function private.record_signup_consent();

begin;
drop trigger if exists on_auth_identity_created_check_consent on auth.identities;
drop trigger if exists on_auth_identity_created_record_consent on auth.identities;
commit;
