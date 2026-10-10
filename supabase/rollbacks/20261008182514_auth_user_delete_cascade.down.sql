-- Rollback: back to the previous NO ACTION rule (users with data can't be deleted again).
begin;
alter table public.profiles
  drop constraint profiles_id_fkey,
  add constraint profiles_id_fkey foreign key (id) references auth.users (id);
alter table public.shifts
  drop constraint shifts_user_id_fkey,
  add constraint shifts_user_id_fkey foreign key (user_id) references auth.users (id);
alter table public.push_subscriptions
  drop constraint push_subscriptions_user_id_fkey,
  add constraint push_subscriptions_user_id_fkey foreign key (user_id) references auth.users (id);
commit;
