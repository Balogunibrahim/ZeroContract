-- Rollback for audit S2: restore the previous grants on public.email_exists.
begin;
grant execute on function public.email_exists(text) to public, anon, authenticated;
commit;
