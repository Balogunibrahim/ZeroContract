-- Reconstructed from production (supabase_migrations.schema_migrations,
-- statements column, read only on 10 Oct 2026) so the repo matches the live
-- history. Already applied in production: do not edit or re-run.

-- INDEX: covering index on shifts foreign key
create index if not exists idx_shifts_user_id on public.shifts(user_id);

-- SHIFTS policies
alter policy "Users can view their own shifts" on public.shifts
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own shifts" on public.shifts
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own shifts" on public.shifts
  using ((select auth.uid()) = user_id);
alter policy "Users can delete their own shifts" on public.shifts
  using ((select auth.uid()) = user_id);

-- PROFILES policies
alter policy "Users can view their own profile" on public.profiles
  using ((select auth.uid()) = id);
alter policy "Users can insert their own profile" on public.profiles
  with check ((select auth.uid()) = id);
alter policy "Users can update their own profile" on public.profiles
  using ((select auth.uid()) = id);

-- PUSH_SUBSCRIPTIONS policy
alter policy "Users can manage their own subscriptions" on public.push_subscriptions
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
