-- Audit S2: stop account enumeration through public.email_exists.
--
-- email_exists is SECURITY DEFINER and executable by anon, so anyone could
-- ask the API whether an email has an account. The log in screen used it to
-- tell "wrong password" from "no account"; it now shows one neutral message
-- and no longer calls it (zc-security-hardening).
--
-- Revoke only. The function stays so the rollback is a single grant and
-- service_role/postgres keep access. Safe in either order with the frontend:
-- an older cached app that still calls it gets an error and already falls
-- back to the neutral message.
--
-- APPLIED to production on 10 October 2026 (npx supabase db push, version
-- 20261010060000) and verified: anon and authenticated cannot execute
-- public.email_exists(text).
-- Rollback: supabase/rollbacks/20261010060000_s2_revoke_email_exists.down.sql

begin;

revoke execute on function public.email_exists(text) from public, anon, authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.email_exists(text)', 'execute')
     or has_function_privilege('authenticated', 'public.email_exists(text)', 'execute') then
    raise exception 'email_exists is still executable by anon or authenticated';
  end if;
end $$;

commit;
