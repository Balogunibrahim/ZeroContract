-- Reconstructed from production (supabase_migrations.schema_migrations,
-- statements column, read only on 10 Oct 2026) so the repo matches the live
-- history. Already applied in production: do not edit or re-run.

alter table public.profiles
  add column if not exists owed_reminder_sent_on date;

comment on column public.profiles.owed_reminder_sent_on is
  'Last date an overdue "you are owed" push was sent, used to cap it to once per week.';
