// Deleting an Auth user failed in production with 23503 on profiles_id_fkey.
// These tests apply every migration to a database shaped like production,
// reproduce the failure, then prove the cascade migration fixes it without
// leaving orphaned rows or touching anyone else's data.
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { freshDb, as, USERS, londonMonth } from "./harness.js";

const HARDENING = "20261007120000_zc110_rls_hardening.sql";
const TIMESHEET = "20261008160000_zc175_shift_timesheet.sql";
const CASCADE = "20261008180000_auth_user_delete_cascade.sql";
const ROLLBACK = new URL("../../supabase/rollbacks/20261008180000_auth_user_delete_cascade.down.sql", import.meta.url);
const ALL = [HARDENING, TIMESHEET, CASCADE];
const migrationSql = () => readFileSync(new URL(`../../supabase/migrations/${CASCADE}`, import.meta.url), "utf8");

const OWNED = [
  ["profiles", "id"],
  ["shifts", "user_id"],
  ["push_subscriptions", "user_id"],
  ["subscriptions", "user_id"],
  ["zero_usage", "user_id"],
];

/** Every public foreign key to auth.users: name, table, rule. */
async function authFks(db) {
  const { rows } = await db.query(`
    select t.relname as tbl, c.conname, c.confdeltype as rule, pg_get_constraintdef(c.oid) as def
    from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and n.nspname = 'public'
    order by 1`);
  return rows;
}

async function counts(db, id) {
  const out = {};
  for (const [tbl, col] of OWNED) {
    const { rows } = await db.query(`select count(*)::int as n from public.${tbl} where ${col} = $1`, [id]);
    out[tbl] = rows[0].n;
  }
  return out;
}

/** Give a user a row in every user owned table. */
async function seedEverything(db, id) {
  await db.query(
    "insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1, '2026-10-01', '09:00', '17:00', 8, 12.5), ($1, '2026-10-02', '20:00', '02:00', 6, 13)",
    [id],
  );
  await db.query("insert into public.push_subscriptions (user_id, subscription) values ($1, $2)", [id, JSON.stringify({ endpoint: `https://push.example/${id}` })]);
  await db.query("insert into public.zero_usage (user_id, month, count) values ($1, $2, 3) on conflict do nothing", [id, londonMonth()]);
  await db.query("insert into public.subscriptions (user_id, status) values ($1, 'active') on conflict (user_id) do nothing", [id]);
}

const deleteUser = (db, id) => db.query("delete from auth.users where id = $1", [id]);

describe("before the migration (production today)", () => {
  it("reproduces the 23503 on profiles_id_fkey", async () => {
    const db = await freshDb({ extraMigrations: [HARDENING, TIMESHEET] });
    await expect(deleteUser(db, USERS.free)).rejects.toMatchObject({ code: "23503", constraint: "profiles_id_fkey" });
  });

  it("matches production: profiles, shifts and push_subscriptions block, subscriptions and zero_usage cascade", async () => {
    const db = await freshDb({ extraMigrations: [HARDENING, TIMESHEET] });
    const rules = Object.fromEntries((await authFks(db)).map((r) => [r.conname, r.rule]));
    expect(rules).toEqual({
      profiles_id_fkey: "a",
      push_subscriptions_user_id_fkey: "a",
      shifts_user_id_fkey: "a",
      subscriptions_user_id_fkey: "c",
      zero_usage_user_id_fkey: "c",
    });
  });
});

describe("after the migration", () => {
  let db;
  beforeEach(async () => {
    db = await freshDb({ extraMigrations: ALL });
  });

  it("every public foreign key to auth.users cascades, with names and columns unchanged", async () => {
    const fks = await authFks(db);
    expect(fks.map((f) => [f.tbl, f.conname])).toEqual([
      ["profiles", "profiles_id_fkey"],
      ["push_subscriptions", "push_subscriptions_user_id_fkey"],
      ["shifts", "shifts_user_id_fkey"],
      ["subscriptions", "subscriptions_user_id_fkey"],
      ["zero_usage", "zero_usage_user_id_fkey"],
    ]);
    for (const f of fks) {
      expect(f.rule, f.conname).toBe("c");
      expect(f.def).toMatch(/REFERENCES auth\.users\(id\) ON DELETE CASCADE$/);
    }
  });

  it("deleting a user with only a profile works and leaves no orphaned profile", async () => {
    await deleteUser(db, USERS.free);
    expect((await counts(db, USERS.free)).profiles).toBe(0);
    const { rows } = await db.query("select count(*)::int as n from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id)");
    expect(rows[0].n).toBe(0);
  });

  it("deleting a user removes their rows in every user owned table", async () => {
    await seedEverything(db, USERS.subscriber);
    expect(await counts(db, USERS.subscriber)).toEqual({ profiles: 1, shifts: 2, push_subscriptions: 1, subscriptions: 1, zero_usage: 1 });
    await deleteUser(db, USERS.subscriber);
    expect(await counts(db, USERS.subscriber)).toEqual({ profiles: 0, shifts: 0, push_subscriptions: 0, subscriptions: 0, zero_usage: 0 });
  });

  it("leaves every other user's data alone", async () => {
    await seedEverything(db, USERS.subscriber);
    await seedEverything(db, USERS.heavyUser);
    const before = await counts(db, USERS.heavyUser);
    await deleteUser(db, USERS.subscriber);
    expect(await counts(db, USERS.heavyUser)).toEqual(before);
    const { rows } = await db.query("select count(*)::int as n from auth.users");
    expect(rows[0].n).toBe(Object.keys(USERS).length - 1);
  });

  it("deletes a user who never made a profile", async () => {
    await deleteUser(db, USERS.newUser);
    const { rows } = await db.query("select 1 from auth.users where id = $1", [USERS.newUser]);
    expect(rows).toHaveLength(0);
  });

  it("still rejects rows for a user that doesn't exist", async () => {
    const ghost = "00000000-0000-0000-0000-0000000000ff";
    await expect(db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1, '2026-10-01', '09:00', '17:00', 8, 12)", [ghost])).rejects.toMatchObject({ code: "23503" });
    await expect(db.query("insert into public.profiles (id, first_name, last_name, profession) values ($1, 'a', 'b', 'c')", [ghost])).rejects.toMatchObject({ code: "23503" });
  });

  it("keeps the user id columns NOT NULL", async () => {
    const { rows } = await db.query(`select table_name, column_name, is_nullable from information_schema.columns
      where table_schema = 'public' and ((table_name = 'profiles' and column_name = 'id') or column_name = 'user_id') order by 1`);
    expect(rows).toHaveLength(5);
    for (const r of rows) expect(r.is_nullable, `${r.table_name}.${r.column_name}`).toBe("NO");
  });
});

describe("RLS after the migration", () => {
  const policies = async (db) => (await db.query("select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2")).rows;

  it("leaves every policy exactly as it was", async () => {
    const before = await policies(await freshDb({ extraMigrations: [HARDENING, TIMESHEET] }));
    const after = await policies(await freshDb({ extraMigrations: ALL }));
    expect(after).toEqual(before);
  });

  it("a signed in user still cannot delete another user's profile or shifts", async () => {
    const db = await freshDb({ extraMigrations: ALL });
    await seedEverything(db, USERS.subscriber);
    await as(db, "authenticated", USERS.free, async () => {
      await db.query("delete from public.profiles where id = $1", [USERS.subscriber]);
      await db.query("delete from public.shifts where user_id = $1", [USERS.subscriber]);
    });
    expect(await counts(db, USERS.subscriber)).toMatchObject({ profiles: 1, shifts: 2 });
  });

  it("a signed in user cannot delete their own profile directly (no delete policy), only the account deletion does", async () => {
    const db = await freshDb({ extraMigrations: ALL });
    await as(db, "authenticated", USERS.free, () => db.query("delete from public.profiles where id = $1", [USERS.free]));
    expect((await counts(db, USERS.free)).profiles).toBe(1);
  });

  it("a signed in user still deletes only their own shifts", async () => {
    const db = await freshDb({ extraMigrations: ALL });
    await seedEverything(db, USERS.free);
    await as(db, "authenticated", USERS.free, () => db.query("delete from public.shifts where user_id = $1", [USERS.free]));
    expect((await counts(db, USERS.free)).shifts).toBe(0);
  });
});

describe("migration safety", () => {
  it("can run twice without error", async () => {
    const db = await freshDb({ extraMigrations: ALL });
    await db.exec(migrationSql());
    expect((await authFks(db)).every((f) => f.rule === "c")).toBe(true);
  });

  it("stops, changing nothing, if another public foreign key to auth.users would still block", async () => {
    const db = await freshDb({ extraMigrations: [HARDENING, TIMESHEET] });
    await db.exec("create table public.notes (id serial primary key, user_id uuid not null references auth.users (id))");
    await expect(db.exec(migrationSql())).rejects.toThrow(/notes_user_id_fkey/);
    await db.exec("rollback").catch(() => {});
    const rules = Object.fromEntries((await authFks(db)).map((r) => [r.conname, r.rule]));
    expect(rules.profiles_id_fkey).toBe("a"); // rolled back as a whole
  });

  it("the rollback restores NO ACTION", async () => {
    const db = await freshDb({ extraMigrations: ALL });
    await db.exec(readFileSync(ROLLBACK, "utf8"));
    const rules = Object.fromEntries((await authFks(db)).map((r) => [r.conname, r.rule]));
    expect(rules).toMatchObject({ profiles_id_fkey: "a", shifts_user_id_fkey: "a", push_subscriptions_user_id_fkey: "a" });
    await expect(deleteUser(db, USERS.free)).rejects.toMatchObject({ code: "23503" });
  });
});
