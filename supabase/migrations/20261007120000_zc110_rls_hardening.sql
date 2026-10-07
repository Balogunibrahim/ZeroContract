-- ZC 110: RLS hardening (defence in depth). Applied to production 7 Oct 2026.
--
-- The live audit found user isolation already holds: every table has RLS on,
-- and every policy compares auth.uid() with the row owner. This migration
-- tightens three things without changing what any signed in user can do:
--
--   1. Policies on profiles, shifts and push_subscriptions apply to the
--      `authenticated` role only, instead of every role. Signed out requests
--      already saw nothing (auth.uid() is null); now they aren't evaluated.
--   2. The anon role loses its table privileges on those three tables. The
--      app only touches them with a signed in session.
--   3. Update policies get an explicit WITH CHECK, so a row can never be
--      moved to another user. Postgres already reuses USING for this; making
--      it explicit stops a future edit from silently dropping it.
--
-- Rollback: supabase/rollbacks/20261007120000_zc110_rls_hardening.down.sql
-- No begin/commit here: the migration runner wraps the whole file in one
-- transaction, so it applies completely or not at all.

-- profiles
drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can view their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can insert their own profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "Users can view their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Users can update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- shifts
drop policy if exists "Users can view their own shifts" on public.shifts;
drop policy if exists "Users can insert their own shifts" on public.shifts;
drop policy if exists "Users can update their own shifts" on public.shifts;
drop policy if exists "Users can delete their own shifts" on public.shifts;
create policy "Users can view their own shifts" on public.shifts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can insert their own shifts" on public.shifts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own shifts" on public.shifts
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own shifts" on public.shifts
  for delete to authenticated using ((select auth.uid()) = user_id);

-- push_subscriptions
drop policy if exists "Users can manage their own subscriptions" on public.push_subscriptions;
create policy "Users can manage their own subscriptions" on public.push_subscriptions
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Signed out requests never need these tables.
revoke all on public.profiles, public.shifts, public.push_subscriptions from anon;
