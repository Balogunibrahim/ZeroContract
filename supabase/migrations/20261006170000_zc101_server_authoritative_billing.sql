-- ============================================================================
-- ZC 101 / ZC 100  Server authoritative Zero+ billing
-- ----------------------------------------------------------------------------
-- Before this migration, Zero+ access lived in profiles.settings (jsonb), which
-- signed-in users can UPDATE through the public API. Anyone could grant
-- themselves Zero+ or point billing-portal at another Stripe customer.
--
-- This migration:
--   1. Adds public.subscriptions: the source of truth for Zero+, writable only
--      by the server (service_role, i.e. the Stripe webhook).
--   2. Adds a trigger on public.profiles so browser requests (anon /
--      authenticated roles) can never add, change or remove the Stripe
--      controlled keys inside settings. Stale client writes keep the server's
--      values instead of overwriting them.
--   3. Adds public.update_my_settings(patch): merges only the keys the client
--      changed, atomically, instead of the client sending the whole object.
--   4. Adds public.zero_usage + public.consume_zero_question(): the free Zero
--      question allowance is counted on the server.
--   5. Backfills existing subscribers and this month's question counts so no
--      legitimate Zero+ user loses access and no free user gets a reset.
--
-- Rollback: supabase/rollbacks/20261006170000_zc101_server_authoritative_billing.down.sql
-- ============================================================================

-- The Supabase CLI / apply_migration run each migration in a transaction.

-- ---------------------------------------------------------------------------
-- 1. Subscriptions (server owned)
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  -- Raw Stripe subscription status ('active', 'trialing', 'past_due',
  -- 'canceled', ...) or 'none'. Entitlement rule (kept identical to the
  -- previous webhook): Zero+ only while status is 'active' or 'trialing'.
  status                 text not null default 'none',
  -- Stripe event.created of the last event applied; lets the webhook ignore
  -- out-of-order deliveries.
  last_event_at          timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

comment on table public.subscriptions is
  'Zero+ subscription state. Written only by the stripe-webhook Edge Function (service_role). Source of truth for premium access.';

alter table public.subscriptions enable row level security;

drop policy if exists "Users can view their own subscription" on public.subscriptions;
create policy "Users can view their own subscription"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

-- No insert/update/delete policies exist, so RLS already blocks client writes.
-- Revoke the privileges too, as a second layer.
revoke insert, update, delete, truncate on public.subscriptions from anon, authenticated;
revoke all on public.subscriptions from anon;

-- ---------------------------------------------------------------------------
-- 2. Protect Stripe controlled keys in profiles.settings
-- ---------------------------------------------------------------------------
-- NOT security definer: current_user must be the caller's role so we can tell
-- browser requests (anon / authenticated) from the server (service_role,
-- postgres).
create or replace function public.protect_billing_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  protected constant text[] := array['zeroPlus', 'zeroPlusStatus', 'stripeCustomerId', 'stripeSubscriptionId'];
  k text;
begin
  if current_user not in ('anon', 'authenticated') then
    return new; -- server side writes (webhook, migrations) pass through
  end if;

  -- Drop whatever the client sent for these keys...
  new.settings := coalesce(new.settings, '{}'::jsonb) - protected;

  -- ...and on UPDATE put back the server's existing values.
  if tg_op = 'UPDATE' and old.settings is not null then
    foreach k in array protected loop
      if old.settings ? k then
        new.settings := jsonb_set(new.settings, array[k], old.settings -> k);
      end if;
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_billing_settings on public.profiles;
create trigger protect_billing_settings
  before insert or update on public.profiles
  for each row execute function public.protect_billing_settings();

-- ---------------------------------------------------------------------------
-- 3. Atomic settings patch for the client
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: runs as the signed-in user, so the existing profiles RLS
-- policies and the trigger above still apply.
create or replace function public.update_my_settings(p_patch jsonb)
returns public.profiles
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.profiles;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'settings patch must be a JSON object' using errcode = '22023';
  end if;

  update public.profiles
     set settings = coalesce(settings, '{}'::jsonb) || p_patch
   where id = auth.uid()
  returning * into result;

  return result;
end;
$$;

revoke execute on function public.update_my_settings(jsonb) from public, anon;
grant execute on function public.update_my_settings(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Server side Zero question allowance
-- ---------------------------------------------------------------------------
create table if not exists public.zero_usage (
  user_id    uuid not null references auth.users (id) on delete cascade,
  month      text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),  -- Europe/London YYYY-MM
  count      integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

comment on table public.zero_usage is
  'Free tier Zero question count per user per month. Written only via consume_zero_question (service_role).';

alter table public.zero_usage enable row level security;

drop policy if exists "Users can view their own Zero usage" on public.zero_usage;
create policy "Users can view their own Zero usage"
  on public.zero_usage for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete, truncate on public.zero_usage from anon, authenticated;
revoke all on public.zero_usage from anon;

-- Atomically uses one question if the user is under p_limit.
-- Concurrent requests cannot both take the last question: the UPDATE only
-- matches while count < p_limit and row locks serialise them.
create or replace function public.consume_zero_question(p_user uuid, p_month text, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used integer;
begin
  insert into public.zero_usage (user_id, month, count)
  values (p_user, p_month, 0)
  on conflict (user_id, month) do nothing;

  update public.zero_usage z
     set count = z.count + 1, updated_at = now()
   where z.user_id = p_user and z.month = p_month and z.count < p_limit
  returning z.count into v_used;

  if found then
    return query select true, v_used;
  else
    return query
      select false, z.count from public.zero_usage z
       where z.user_id = p_user and z.month = p_month;
  end if;
end;
$$;

revoke execute on function public.consume_zero_question(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.consume_zero_question(uuid, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Backfill
-- ---------------------------------------------------------------------------
-- 5a. Existing subscribers: only profiles carrying Stripe IDs (written by the
--     webhook). Status is copied as is, so access is unchanged for them.
insert into public.subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, updated_at)
select p.id,
       nullif(p.settings ->> 'stripeCustomerId', ''),
       nullif(p.settings ->> 'stripeSubscriptionId', ''),
       coalesce(
         nullif(p.settings ->> 'zeroPlusStatus', ''),
         case when (p.settings ->> 'zeroPlus') = 'true' then 'active' else 'none' end
       ),
       now()
  from public.profiles p
  join auth.users u on u.id = p.id
 where p.settings ->> 'stripeSubscriptionId' like 'sub\_%'
    or p.settings ->> 'stripeCustomerId' like 'cus\_%'
on conflict (user_id) do nothing;

-- 5b. Keep the display flag honest: anyone showing zeroPlus=true with no
--     Stripe backed subscription row never paid (the webhook always stores
--     the IDs). 0 rows in production at the time of writing.
update public.profiles p
   set settings = jsonb_set(p.settings, '{zeroPlus}', 'false'::jsonb)
 where (p.settings ->> 'zeroPlus') = 'true'
   and not exists (
     select 1 from public.subscriptions s
      where s.user_id = p.id and s.status in ('active', 'trialing')
   );

-- 5c. Carry over this month's client side question counts so nobody's
--     allowance is reset by the switch.
insert into public.zero_usage (user_id, month, count)
select p.id,
       p.settings -> 'zero' ->> 'month',
       greatest(0, least(1000, coalesce((p.settings -> 'zero' ->> 'count')::integer, 0)))
  from public.profiles p
  join auth.users u on u.id = p.id
 where p.settings -> 'zero' ->> 'month' = to_char(now() at time zone 'Europe/London', 'YYYY-MM')
   and (p.settings -> 'zero' ->> 'count') ~ '^[0-9]+$'
on conflict (user_id, month) do nothing;

