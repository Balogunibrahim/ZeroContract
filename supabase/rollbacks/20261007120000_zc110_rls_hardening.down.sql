-- Rollback for 20261007120000_zc110_rls_hardening.sql: restores the policies
-- and anon grants exactly as they were before (live audit, 7 Oct 2026).
begin;

drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can view their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can insert their own profile" on public.profiles
  for insert with check ((select auth.uid()) = id);
create policy "Users can view their own profile" on public.profiles
  for select using ((select auth.uid()) = id);
create policy "Users can update their own profile" on public.profiles
  for update using ((select auth.uid()) = id);

drop policy if exists "Users can view their own shifts" on public.shifts;
drop policy if exists "Users can insert their own shifts" on public.shifts;
drop policy if exists "Users can update their own shifts" on public.shifts;
drop policy if exists "Users can delete their own shifts" on public.shifts;
create policy "Users can view their own shifts" on public.shifts
  for select using ((select auth.uid()) = user_id);
create policy "Users can insert their own shifts" on public.shifts
  for insert with check ((select auth.uid()) = user_id);
create policy "Users can update their own shifts" on public.shifts
  for update using ((select auth.uid()) = user_id);
create policy "Users can delete their own shifts" on public.shifts
  for delete using ((select auth.uid()) = user_id);

drop policy if exists "Users can manage their own subscriptions" on public.push_subscriptions;
create policy "Users can manage their own subscriptions" on public.push_subscriptions
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant all on public.profiles, public.shifts, public.push_subscriptions to anon;

commit;
