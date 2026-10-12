-- Baseline for the D6 local Supabase check: the public tables as they existed
-- in production before the tracked migrations, copied from tests/db/harness.js
-- (Supabase itself provides the roles and the auth schema). LOCAL USE ONLY.
-- The verify script then applies the production migrations and D6 on top.

begin;
create table public.profiles (
  id uuid primary key references auth.users (id),
  first_name text not null,
  last_name text not null,
  profession text not null,
  tax_region text default 'rest_of_uk',
  other_income numeric default 0,
  privacy_consent boolean default false,
  privacy_consent_at timestamptz,
  created_at timestamptz default now(),
  home_address text,
  settings jsonb not null default '{}'::jsonb,
  owed_reminder_sent_on date
);
alter table public.profiles enable row level security;
create policy "Users can insert their own profile" on public.profiles
  for insert with check ((select auth.uid()) = id);
create policy "Users can view their own profile" on public.profiles
  for select using ((select auth.uid()) = id);
create policy "Users can update their own profile" on public.profiles
  for update using ((select auth.uid()) = id);

-- Shifts and push subscriptions, as on the live project (ZC 110).
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  date date not null,
  start_time time not null,
  end_time time not null,
  hours numeric not null,
  rate numeric not null,
  payday date,
  paid boolean default false,
  notes text,
  created_at timestamptz default now(),
  payday_reminder_sent boolean default false,
  day_before_reminder_sent boolean default false,
  hour_before_reminder_sent boolean default false,
  travel_cost numeric default 0,
  work_address text,
  distance_km numeric,
  employer text,
  travel_mode text
);
alter table public.shifts enable row level security;
create policy "Users can view their own shifts" on public.shifts
  for select using ((select auth.uid()) = user_id);
create policy "Users can insert their own shifts" on public.shifts
  for insert with check ((select auth.uid()) = user_id);
create policy "Users can update their own shifts" on public.shifts
  for update using ((select auth.uid()) = user_id);
create policy "Users can delete their own shifts" on public.shifts
  for delete using ((select auth.uid()) = user_id);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  subscription jsonb not null,
  device_hint text,
  created_at timestamptz default now(),
  unique (user_id, subscription)
);
alter table public.push_subscriptions enable row level security;
create policy "Users can manage their own subscriptions" on public.push_subscriptions
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
