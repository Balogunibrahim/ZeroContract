-- Reconstructed from production (supabase_migrations.schema_migrations,
-- statements column, read only on 10 Oct 2026) so the repo matches the live
-- history. Already applied in production: do not edit or re-run.

create or replace function public.email_exists(p_email text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists(
    select 1 from auth.users where lower(email) = lower(trim(p_email))
  );
$$;

grant execute on function public.email_exists(text) to anon, authenticated;
