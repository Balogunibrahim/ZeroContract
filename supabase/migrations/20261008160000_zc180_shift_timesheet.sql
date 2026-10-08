-- ZC 180: timesheet details on shifts (what actually happened).
--
-- Adds three optional columns to public.shifts:
--   actual_start_time  time      clock in, when the worker records it
--   actual_end_time    time      clock out (earlier than clock in = next day)
--   break_minutes      integer   unpaid break, 0 to 1440
--
-- Smallest change: nullable columns, no defaults, so every existing shift is
-- untouched (all three stay null) and nothing is rewritten.
-- RLS: no change needed. The row policies on public.shifts
-- ((select auth.uid()) = user_id, ZC 110) already cover every column, so
-- each user can only read and write their own timesheet details.
-- Clock in and out are both set or both empty; a break is never negative.
--
-- Rollback: supabase/rollbacks/20261008160000_zc180_shift_timesheet.down.sql

begin;

alter table public.shifts
  add column if not exists actual_start_time time,
  add column if not exists actual_end_time time,
  add column if not exists break_minutes integer;

alter table public.shifts
  drop constraint if exists shifts_break_minutes_range,
  add constraint shifts_break_minutes_range check (break_minutes is null or (break_minutes >= 0 and break_minutes <= 1440)),
  drop constraint if exists shifts_actual_times_pair,
  add constraint shifts_actual_times_pair check ((actual_start_time is null) = (actual_end_time is null));

comment on column public.shifts.actual_start_time is 'ZC 180: actual clock in, recorded by the worker (null when not recorded)';
comment on column public.shifts.actual_end_time is 'ZC 180: actual clock out; earlier than clock in means the next day';
comment on column public.shifts.break_minutes is 'ZC 180: unpaid break in minutes (null when not recorded)';

commit;
