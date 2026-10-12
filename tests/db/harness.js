// In-process Postgres (PGlite) with a minimal stand-in for Supabase's auth
// schema and API roles, so the real migration file can be applied and its
// trigger, functions, grants and RLS exercised as anon / authenticated /
// service_role.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = new URL(
  "../../supabase/migrations/20261006170000_zc101_server_authoritative_billing.sql",
  import.meta.url,
);

// Mirrors the live project: roles, auth.uid(), default grants, and the
// profiles table + RLS policies as they exist before this migration.
const SUPABASE_BASELINE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb,  -- sign up details (user editable)
  raw_app_meta_data jsonb,   -- provider etc. (server only)
  email_confirmed_at timestamptz
);
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,       -- 'email', 'google', ...
  created_at timestamptz default now()
);
-- Supabase Auth creates, updates and deletes users as this role.
create role supabase_auth_admin nologin;
grant usage on schema auth to supabase_auth_admin;
grant select, insert, update, delete on auth.users, auth.identities to supabase_auth_admin;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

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
`;

export const USERS = {
  free: "00000000-0000-0000-0000-00000000000a",
  subscriber: "00000000-0000-0000-0000-00000000000b",
  fakePlus: "00000000-0000-0000-0000-00000000000c",
  heavyUser: "00000000-0000-0000-0000-00000000000d",
  newUser: "00000000-0000-0000-0000-00000000000e",
};

export function londonMonth(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).formatToParts(d);
  return `${p.find((x) => x.type === "year").value}-${p.find((x) => x.type === "month").value}`;
}

/** Fresh database: baseline, seed data shaped like production, then the migration(s). */
export async function freshDb({ extraMigrations = [] } = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_BASELINE);

  const ids = Object.values(USERS);
  for (const id of ids) await db.query("insert into auth.users (id) values ($1)", [id]);

  const seed = [
    [USERS.free, { theme: "dark", employers: [{ name: "Tesco", rate: 12.5 }] }],
    [USERS.subscriber, { zeroPlus: true, zeroPlusStatus: "active", stripeCustomerId: "cus_REAL", stripeSubscriptionId: "sub_REAL", theme: "light" }],
    // Self granted via the old hole: no Stripe IDs.
    [USERS.fakePlus, { zeroPlus: true }],
    [USERS.heavyUser, { zero: { month: londonMonth(), count: 7 } }],
  ];
  for (const [id, settings] of seed) {
    await db.query(
      "insert into public.profiles (id, first_name, last_name, profession, settings) values ($1, 'T', 'User', '', $2)",
      [id, JSON.stringify(settings)],
    );
  }

  await db.exec(readFileSync(MIGRATION, "utf8"));
  for (const m of extraMigrations) await db.exec(readFileSync(new URL(`../../supabase/migrations/${m}`, import.meta.url), "utf8"));
  return db;
}

/** Run `fn` as an API role. `uid` sets auth.uid() for authenticated requests. */
export async function as(db, role, uid, fn) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || ""]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

export async function settingsOf(db, id) {
  const { rows } = await db.query("select settings from public.profiles where id = $1", [id]);
  return rows[0]?.settings;
}
