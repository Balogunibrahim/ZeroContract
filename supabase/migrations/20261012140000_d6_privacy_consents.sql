-- D6: server side privacy consent record.
--
-- NOT APPLIED. Needs explicit approval (APPLY) before running in production.
-- Before APPLY: the local Supabase check (scripts/d6-local/verify.mjs) must
-- pass, and the signup flow from PR 73 must be verified on production (D11).
-- Design, evidence and rollback: docs/security/d6-privacy-consent.md
-- Rollbacks: supabase/rollbacks/20261012140000_d6_privacy_consents.down.sql (full)
--            supabase/rollbacks/20261012140000_d6_privacy_consents.stage_a.down.sql (emergency)
--
-- What it does
-- * public.privacy_consents: one row per account and policy version, written
--   only by a trigger on auth.users when Supabase Auth creates an email
--   account whose sign up request carries privacy_consent = true and a
--   supported privacy_policy_version. The time comes from the database.
-- * An email sign up without valid consent is refused (the auth.users insert
--   fails), so no account, profile or record is left behind.
-- * Google (and any non email provider): not blocked, no record (D9).
-- * Admin created email accounts: only with consent details and
--   app_metadata.consent_source = 'admin_attested' (service role only).
-- * No API role can write the table; service_role can read it (D10, D12).
--   UPDATE, DELETE and TRUNCATE are refused for every role, except the delete
--   cascaded from deleting the account (D8).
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

-- Immutable: no UPDATE, no DELETE, no TRUNCATE, for any role, except the
-- delete cascaded from deleting the account (the auth user row is gone).
create function private.block_consent_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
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

-- Record consent when Supabase Auth creates the account.
create function private.record_signup_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  provider text := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  consent  jsonb := new.raw_user_meta_data -> 'privacy_consent';
  version  text := new.raw_user_meta_data ->> 'privacy_policy_version';
  src      text := case when new.raw_app_meta_data ->> 'consent_source' = 'admin_attested' then 'admin_attested' else 'signup' end;
begin
  if provider <> 'email' then
    return new; -- Google etc: no consent captured by that flow, so no record (D9)
  end if;
  if consent is distinct from 'true'::jsonb then
    raise exception 'privacy consent is required to create an account' using errcode = 'P0001';
  end if;
  if version is null or version not in ('2026-10') then
    raise exception 'unsupported privacy policy version' using errcode = 'P0001';
  end if;
  insert into public.privacy_consents (user_id, policy_version, accepted, source)
  values (new.id, version, true, src)
  on conflict (user_id, policy_version) do nothing;
  return new;
end $$;
revoke all on function private.record_signup_consent() from public, anon, authenticated, service_role;
create trigger on_auth_user_created_record_consent
  after insert on auth.users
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
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_user_created_record_consent' and tgrelid = 'auth.users'::regclass) then
    raise exception 'D6: auth.users trigger missing';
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
     or has_function_privilege('service_role', 'private.record_signup_consent()', 'execute') then
    raise exception 'D6: record_signup_consent is executable by an API role';
  end if;
end $$;

commit;
