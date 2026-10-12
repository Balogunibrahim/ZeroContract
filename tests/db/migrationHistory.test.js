// Audit S4: the repo's migrations must match production's history exactly,
// so `supabase db push` never tries to re-run something already applied.
// Audit S2: the email_exists revoke stops signed out account lookups.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { freshDb, as, USERS } from "./harness.js";

const dir = new URL("../../supabase/migrations/", import.meta.url);
const rollbacks = new URL("../../supabase/rollbacks/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

// supabase_migrations.schema_migrations in production, read on 10 Oct 2026.
const PRODUCTION_HISTORY = [
  "20260720194509_add_settings_to_profiles",
  "20260720201311_add_employer_to_shifts",
  "20260721115233_add_travel_mode_to_shifts",
  "20260721115818_add_email_exists_function",
  "20260726103125_optimize_rls_and_add_shifts_index",
  "20260803204827_add_owed_reminder_sent_on_to_profiles",
  "20261006170000_zc101_server_authoritative_billing",
  "20261007120000_zc110_rls_hardening",
  "20261008154434_zc175_shift_timesheet",
  "20261008182514_auth_user_delete_cascade",
  "20261010060000_s2_revoke_email_exists",
];
// Written but not yet applied (each needs APPLY). Add here when proposing one;
// move it into PRODUCTION_HISTORY once applied.
const PENDING = ["20261012140000_d6_privacy_consents"];

describe("S4: migration history matches production", () => {
  it("the repo holds exactly production's history plus the pending migrations, in order", () => {
    expect(files.map((f) => f.replace(/\.sql$/, ""))).toEqual([...PRODUCTION_HISTORY, ...PENDING]);
  });

  it("names are <14 digit version>_<snake_name>.sql with no duplicate versions", () => {
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    const versions = files.map((f) => f.slice(0, 14));
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("every rollback belongs to a migration", () => {
    for (const r of readdirSync(rollbacks).filter((f) => f.endsWith(".down.sql"))) {
      // A migration can have a staged rollback too, e.g. <name>.stage_a.down.sql (D6).
      expect(files, r).toContain(r.replace(/(\.stage_[a-z]+)?\.down\.sql$/, ".sql"));
    }
  });

  it("pending migrations say they are not applied", () => {
    for (const p of PENDING) expect(readFileSync(new URL(`${p}.sql`, dir), "utf8")).toMatch(/NOT APPLIED/);
  });

  it("applied migrations do not say they are not applied", () => {
    for (const p of PRODUCTION_HISTORY) expect(readFileSync(new URL(`${p}.sql`, dir), "utf8"), p).not.toMatch(/NOT APPLIED/);
  });
});

describe("S2: email_exists is no longer callable without the service role", () => {
  const ADD = "20260721115818_add_email_exists_function.sql";
  const REVOKE = "20261010060000_s2_revoke_email_exists.sql";
  const call = (db, role) => as(db, role, role === "authenticated" ? USERS.free : null, () => db.query("select public.email_exists($1) as e", ["nobody@example.com"]));

  it("before: anyone, signed out or in, can check an email (the finding)", async () => {
    const db = await freshDb({ extraMigrations: [ADD] });
    expect((await call(db, "anon")).rows[0].e).toBe(false);
    expect((await call(db, "authenticated")).rows[0].e).toBe(false);
  });

  it("after: anon and signed in users are refused; service_role still works", async () => {
    const db = await freshDb({ extraMigrations: [ADD, REVOKE] });
    await expect(call(db, "anon")).rejects.toThrow(/permission denied/);
    await expect(call(db, "authenticated")).rejects.toThrow(/permission denied/);
    expect((await call(db, "service_role")).rows[0].e).toBe(false);
  });

  it("the rollback restores the old grants", async () => {
    const db = await freshDb({ extraMigrations: [ADD, REVOKE] });
    await db.exec(readFileSync(new URL("20261010060000_s2_revoke_email_exists.down.sql", rollbacks), "utf8"));
    expect((await call(db, "anon")).rows[0].e).toBe(false);
  });
});
