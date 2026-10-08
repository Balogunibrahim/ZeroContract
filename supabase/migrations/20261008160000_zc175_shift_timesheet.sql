-- ZC 175 Timesheet: what actually happened on a shift.
--
-- Exactly three nullable columns on public.shifts and two checks. Nothing
-- else: no defaults, no data changes, no policy, grant, trigger, function or
-- comment changes. Existing shifts keep null in all three columns.
--   actual_start_time  time     clock in
--   actual_end_time    time     clock out (at or before clock in = next day)
--   break_minutes      integer  unpaid break, 0 to 1440
-- RLS: the existing row policies on public.shifts ((select auth.uid()) =
-- user_id, ZC 110) already cover new columns.
--
-- Rollback: supabase/rollbacks/20261008160000_zc175_shift_timesheet.down.sql

begin;

alter table public.shifts
  add column actual_start_time time,
  add column actual_end_time time,
  add column break_minutes integer;

alter table public.shifts
  add constraint shifts_break_minutes_range check (break_minutes is null or (break_minutes >= 0 and break_minutes <= 1440)),
  add constraint shifts_actual_times_pair check ((actual_start_time is null) = (actual_end_time is null));

commit;
