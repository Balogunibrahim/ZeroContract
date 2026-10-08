-- Let an Auth user be deleted (dashboard or auth.admin.deleteUser).
--
-- Deleting a user failed with 23503 on profiles_id_fkey: profiles, shifts and
-- push_subscriptions referenced auth.users with the default NO ACTION, so any
-- user with a profile could not be deleted. All three hold data owned by that
-- one user and nothing else, so deleting the user deletes them, as
-- subscriptions and zero_usage already do (ZC 101). The privacy policy already
-- promises this: deleting an account deletes the profile and shifts.
--
-- Only the ON DELETE rule changes. Columns, names, NOT NULL, indexes and RLS
-- are untouched. Production had no orphaned rows when this was written, so the
-- constraints validate as they are re-added.

begin;

alter table public.profiles
  drop constraint profiles_id_fkey,
  add constraint profiles_id_fkey
    foreign key (id) references auth.users (id) on delete cascade;

alter table public.shifts
  drop constraint shifts_user_id_fkey,
  add constraint shifts_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete cascade;

alter table public.push_subscriptions
  drop constraint push_subscriptions_user_id_fkey,
  add constraint push_subscriptions_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete cascade;

-- Stop if any public foreign key to auth.users would still block a delete.
do $$
declare blocking text;
begin
  select string_agg(c.conname, ', ') into blocking
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where c.contype = 'f'
    and c.confrelid = 'auth.users'::regclass
    and n.nspname = 'public'
    and c.confdeltype <> 'c';
  if blocking is not null then
    raise exception 'foreign keys to auth.users without ON DELETE CASCADE: %', blocking;
  end if;
end $$;

commit;
