-- Reconstructed from production (supabase_migrations.schema_migrations,
-- statements column, read only on 10 Oct 2026) so the repo matches the live
-- history. Already applied in production: do not edit or re-run.

alter table public.shifts
  add column if not exists travel_mode text;
