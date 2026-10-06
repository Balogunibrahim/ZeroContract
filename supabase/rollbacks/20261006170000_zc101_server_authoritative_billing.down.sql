-- Rollback for 20261006170000_zc101_server_authoritative_billing.sql
-- Not in supabase/migrations on purpose, so the CLI never applies it.
-- Run manually (SQL editor) only if the migration must be reverted, AFTER
-- redeploying the previous Edge Function versions.
--
-- Before dropping subscriptions, its state is mirrored back into
-- profiles.settings so the old code paths keep working for real subscribers.
-- WARNING: reverting reopens the self-grant hole this migration closed.

begin;

update public.profiles p
   set settings = coalesce(p.settings, '{}'::jsonb)
       || jsonb_strip_nulls(jsonb_build_object(
            'zeroPlus', s.status in ('active', 'trialing'),
            'zeroPlusStatus', s.status,
            'stripeCustomerId', s.stripe_customer_id,
            'stripeSubscriptionId', s.stripe_subscription_id))
  from public.subscriptions s
 where s.user_id = p.id;

drop trigger if exists protect_billing_settings on public.profiles;
drop function if exists public.protect_billing_settings();
drop function if exists public.update_my_settings(jsonb);
drop function if exists public.consume_zero_question(uuid, text, integer);
drop table if exists public.zero_usage;
drop table if exists public.subscriptions;

commit;
