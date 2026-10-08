-- Rollback for 20261008160000_zc180_shift_timesheet.sql.
-- Removes the timesheet columns. Any actual times and breaks recorded since
-- are lost; shifts.hours keeps whatever was saved.
-- Deploy a frontend without ZC 180 first, or saves that include these
-- columns will fail.

begin;

alter table public.shifts
  drop constraint if exists shifts_actual_times_pair,
  drop constraint if exists shifts_break_minutes_range;

alter table public.shifts
  drop column if exists break_minutes,
  drop column if exists actual_end_time,
  drop column if exists actual_start_time;

commit;
