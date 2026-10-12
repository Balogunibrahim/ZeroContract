-- D6: server side privacy consent record.
--
-- APPLIED IN PRODUCTION on 12 Oct 2026 (version 20261012140000).
-- Local Supabase verification: 28 passed, 0 failed. Production read-only
-- schema/permission/profile checks and signup/deletion live tests passed.
-- Details: docs/security/d6-privacy-consent.md.
-- Design, evidence and rollback: docs/security/d6-privacy-consent.md
-- Rollbacks: supabase/rollbacks/20261012140000_d6_privacy_consents.down.sql (full)
--            supabase/rollbacks/20261012140000_d6_privacy_consents.stage_a.down.sql (emergency)
--
-- What it does
-- * public.privacy_consents: one row per account and policy version. The
--   time comes from the database.
-- * How Supabase Auth creates an account (diagnostic in the local check, run
--   3 on 12 Oct 2026): in one transaction it inserts auth.users with the
--   user metadata and app metadata provider/providers, inserts the
--   account's auth.identities row, then updates auth.users; any extra
--   app_metadata (such as consent_source) only appears in those later
--   updates. So the record is taken at commit, and the provider is read
--   from auth.identities, the one place it is always explicit.
-- * Check (immediate, on auth.identities insert): when an account is created
--   with an email identity, its sign up details must carry
--   privacy_consent = true and a supported privacy_policy_version, otherwise
--   the transaction fails: no account, profile, identity or record, and no
--   confirmation email (the check runs before Auth sends it).
-- * Record (deferred to commit): inserts the consent row, with source
--   'admin_attested' only if app_metadata.consent_source says so at commit
--   (app metadata can only be set with the service role key).
-- * "Account created" means the email identity is the user's only identity.
--   Linking an email identity to an existing Google account is not checked
--   and gets no record. Google and other providers: not blocked, no record.
-- * No API role can write the table; service_role can read it.
--   UPDATE, DELETE and TRUNCATE are refused for every role, except a delete
--   fired from inside another trigger, which is the foreign key cascade when
--   the account is deleted.
-- * profiles.privacy_consent and privacy_consent_at: set from the record on
--   insert, frozen on update, for anon, authenticated and service_role.
--   Existing values are left as they are; no consent rows are invented.
--
-- Not tamper proof: the database owner (postgres, the dashboard, migrations)
-- and Supabase platform administrators can still disable triggers or drop
-- the table.

begin;

create schema if not exists private;
revoke all on schema private from public;
-- The profile trigger (runs as the API role) calls one lookup function here.
grant usage on schema private to anon, authenticated, service_role;

create table public.privacy_consents (
  user_id        uuid not null references auth.users (id) on delete cascade,
  policy_version text not null check (policy_version in ('2026-10')),
  accepted       boolean not null check (accepted),
  source         text not null default 'signup' check (source in ('signup', 'admin_attested')),
  recorded_at    timestamptz not null default now(),
  primary key (user_id, policy_version)
);
alter table public.privacy_consents enable row level security;
-- No policies: no API role can read or write rows through RLS.
revoke all on public.privacy_consents from public, anon, authenticated, service_role;
grant select on public.privacy_consents to service_role;

-- Immutable: no UPDATE, no DELETE, no TRUNCATE, for any role. The one
-- exception is the delete made by the foreign key cascade when the account
-- is deleted: Postgres runs it from inside the auth.users delete's own
-- trigger, so it arrives nested (pg_trigger_depth() > 1). A direct DELETE
-- is never nested. No API role has DELETE at all, so only the owner could
-- write a trigger that nests a delete, and the owner can bypass this anyway.
create function private.block_consent_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'privacy consent records cannot be changed or deleted' using errcode = '42501';
end $$;
create trigger privacy_consents_immutable
  before update or delete on public.privacy_consents
  for each row execute function private.block_consent_changes();

create function private.block_consent_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'privacy consent records cannot be truncated' using errcode = '42501';
end $$;
create trigger privacy_consents_no_truncate
  before truncate on public.privacy_consents
  for each statement execute function private.block_consent_truncate();

-- Consent rules for an email account's sign up details.
create function private.assert_signup_consent(meta jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare
  version text := meta ->> 'privacy_policy_version';
begin
  if (meta -> 'privacy_consent') is distinct from 'true'::jsonb then
    raise exception 'privacy consent is required to create an account' using errcode = 'P0001';
  end if;
  if version is null or version not in ('2026-10') then
    raise exception 'unsupported privacy policy version' using errcode = 'P0001';
  end if;
  return version;
end $$;
revoke all on function private.assert_signup_consent(jsonb) from public, anon, authenticated, service_role;

-- Is this identity the user's only one (the account is being created)?
create function private.is_first_identity(p_identity uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from auth.identities i where i.user_id = p_user and i.id <> p_identity)
$$;
revoke all on function private.is_first_identity(uuid, uuid) from public, anon, authenticated, service_role;

-- Check, immediately when Auth inserts the email identity of a new account.
create function private.check_signup_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'email' and private.is_first_identity(new.id, new.user_id) then
    perform private.assert_signup_consent((select u.raw_user_meta_data from auth.users u where u.id = new.user_id));
  end if;
  return new;
end $$;
revoke all on function private.check_signup_consent() from public, anon, authenticated, service_role;
create trigger on_auth_identity_created_check_consent
  after insert on auth.identities
  for each row execute function private.check_signup_consent();

-- Record, at commit, when Auth has finished writing the account (app
-- metadata is written after the inserts).
create function private.record_signup_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb;
  app jsonb;
  version text;
begin
  if new.provider <> 'email' or not private.is_first_identity(new.id, new.user_id) then
    return null;
  end if;
  select u.raw_user_meta_data, u.raw_app_meta_data into meta, app from auth.users u where u.id = new.user_id;
  if not found then
    return null; -- account removed again in the same transaction
  end if;
  version := private.assert_signup_consent(meta);
  insert into public.privacy_consents (user_id, policy_version, accepted, source)
  values (new.user_id, version, true,
          case when app ->> 'consent_source' = 'admin_attested' then 'admin_attested' else 'signup' end)
  on conflict (user_id, policy_version) do nothing;
  return null;
end $$;
revoke all on function private.record_signup_consent() from public, anon, authenticated, service_role;
create constraint trigger on_auth_identity_created_record_consent
  after insert on auth.identities
  deferrable initially deferred
  for each row execute function private.record_signup_consent();

-- Profile consent columns: the browser can no longer set or change them.
-- Only ever the caller's own consent time (auth.uid()), never another account's.
create function private.my_consent_recorded_at() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(recorded_at) from public.privacy_consents where user_id = auth.uid()
$$;
revoke all on function private.my_consent_recorded_at() from public;
grant execute on function private.my_consent_recorded_at() to anon, authenticated, service_role;

create function public.protect_privacy_consent() returns trigger
language plpgsql set search_path = '' as $$
declare at timestamptz;
begin
  if current_user not in ('anon', 'authenticated', 'service_role') then
    return new; -- migrations and the database owner pass through
  end if;
  if tg_op = 'INSERT' then
    -- RLS already forces new.id = auth.uid() for users; server inserts get null.
    at := case when new.id = auth.uid() then private.my_consent_recorded_at() end;
    new.privacy_consent := at is not null;
    new.privacy_consent_at := at;
  else
    new.privacy_consent := old.privacy_consent;
    new.privacy_consent_at := old.privacy_consent_at;
  end if;
  return new;
end $$;
revoke all on function public.protect_privacy_consent() from public, anon, authenticated, service_role;
create trigger protect_privacy_consent
  before insert or update on public.profiles
  for each row execute function public.protect_privacy_consent();

comment on table public.privacy_consents is 'Server recorded privacy consent from the account creating request (D6). One row per account and policy version.';
comment on column public.profiles.privacy_consent is 'Before D6: written by the app at profile creation, not server verified. After D6: copied from public.privacy_consents on insert, never changed by the app.';
comment on column public.profiles.privacy_consent_at is 'Before D6: browser clock at profile creation. After D6: privacy_consents.recorded_at on insert, never changed by the app.';

-- Stop if anything isn't as intended.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_identity_created_check_consent' and tgrelid = 'auth.identities'::regclass) then
    raise exception 'D6: auth.identities check trigger missing';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_identity_created_record_consent' and tgrelid = 'auth.identities'::regclass and tgdeferrable and tginitdeferred) then
    raise exception 'D6: auth.identities record trigger missing or not deferred';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'protect_privacy_consent' and tgrelid = 'public.profiles'::regclass) then
    raise exception 'D6: profiles trigger missing';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.privacy_consents'::regclass) then
    raise exception 'D6: RLS is off on privacy_consents';
  end if;
  if has_table_privilege('anon', 'public.privacy_consents', 'select, insert, update, delete, truncate')
     or has_table_privilege('authenticated', 'public.privacy_consents', 'select, insert, update, delete, truncate')
     or has_table_privilege('service_role', 'public.privacy_consents', 'insert, update, delete, truncate')
     or not has_table_privilege('service_role', 'public.privacy_consents', 'select') then
    raise exception 'D6: privacy_consents grants are not as intended';
  end if;
  if has_function_privilege('authenticated', 'private.record_signup_consent()', 'execute')
     or has_function_privilege('service_role', 'private.record_signup_consent()', 'execute')
     or has_function_privilege('authenticated', 'private.check_signup_consent()', 'execute')
     or has_function_privilege('service_role', 'private.check_signup_consent()', 'execute') then
    raise exception 'D6: a consent trigger function is executable by an API role';
  end if;
end $$;

commit;
