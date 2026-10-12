// D6: server side privacy consent record (migration 20261012140000).
// PGlite with the repo's Supabase stand in. Supabase Auth is simulated the
// way the local diagnostic showed it writes an account, as
// supabase_auth_admin in one transaction: insert auth.users (user metadata,
// provider), insert the auth.identities row, then UPDATE to add extra app
// metadata (consent_source).
// The real Supabase check is scripts/d6-local/verify.mjs (needs Docker).
import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { freshDb, as, USERS } from "./harness.js";

const PROD = ["20261007120000_zc110_rls_hardening.sql", "20261008154434_zc175_shift_timesheet.sql", "20261008182514_auth_user_delete_cascade.sql"];
const D6 = "20261012140000_d6_privacy_consents";
const file = (dir, name) => readFileSync(new URL(`../../supabase/${dir}/${name}`, import.meta.url), "utf8");
const UP = file("migrations", `${D6}.sql`);
const DOWN_FULL = file("rollbacks", `${D6}.down.sql`);
const DOWN_STAGE_A = file("rollbacks", `${D6}.stage_a.down.sql`);
const RECOVER = `begin;
create trigger on_auth_identity_created_check_consent after insert on auth.identities
  for each row execute function private.check_signup_consent();
create constraint trigger on_auth_identity_created_record_consent after insert on auth.identities
  deferrable initially deferred for each row execute function private.record_signup_consent();
commit;`;

// Build each starting database once, then give every test its own copy
// (PGlite data directory dump), instead of rebuilding from scratch per test.
let baseDump, d6Dump;
const clone = async (dump) => { const db = new PGlite({ loadDataDir: dump }); await db.waitReady; return db; };
beforeAll(async () => {
  const base = await freshDb({ extraMigrations: PROD });
  baseDump = await base.dumpDataDir("none");
  const d6 = await clone(baseDump);
  await d6.exec(UP);
  d6Dump = await d6.dumpDataDir("none");
}, 120000);
const before = () => clone(baseDump);
const withD6 = async (sql = UP) => {
  if (sql === UP) return clone(d6Dump);
  const db = await before();
  await db.exec(sql);
  return db;
};

const uid = (i) => `10000000-0000-0000-0000-${String(i).padStart(12, "0")}`;
const META = (o = {}) => JSON.stringify({ first_name: "Sam", tax_region: "scotland", privacy_consent: true, privacy_policy_version: "2026-10", ...o });
async function authAdmin(db, fn) { await db.exec("set role supabase_auth_admin"); try { return await fn(); } finally { await db.exec("reset role"); } }
const lit = (v) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
// Runs SQL as Supabase Auth in one transaction; on failure rolls back like Auth does.
async function authTxn(db, sql) {
  await db.exec("set role supabase_auth_admin");
  try { await db.exec(`begin; ${sql} commit;`); }
  catch (e) { await db.exec("rollback").catch(() => {}); throw e; }
  finally { await db.exec("reset role"); }
}
// Account creation in Supabase Auth's order, as the local diagnostic showed:
// user (with provider/providers), identity, then updates that add any extra
// app metadata such as consent_source.
const signup = (db, id, meta, { provider = "email", ...extraApp } = {}) => authTxn(db, `
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
    values ('${id}', '${id}@t.test', ${lit(meta)}, ${lit(JSON.stringify({ provider, providers: [provider] }))});
  insert into auth.identities (user_id, provider) values ('${id}', '${provider}');
  update auth.users set raw_app_meta_data = raw_app_meta_data || ${lit(JSON.stringify(extraApp))} where id = '${id}';`);
const deleteAccount = (db, id) => authAdmin(db, () => db.query("delete from auth.users where id = $1", [id]));
const createProfile = (db, id) =>
  as(db, "authenticated", id, () => db.query("insert into public.profiles (id, first_name, last_name, profession, privacy_consent, privacy_consent_at) values ($1, 'Sam', '', '', true, '2001-01-01T00:00:00Z')", [id]));
const count = async (db, q, p = []) => (await db.query(q, p)).rows[0].n;
const consents = (db, id) => db.query("select policy_version, accepted, source, recorded_at from public.privacy_consents where user_id = $1", [id]).then((r) => r.rows);
const profileConsent = (db, id) => db.query("select privacy_consent, privacy_consent_at from public.profiles where id = $1", [id]).then((r) => r.rows[0]);

describe("D6: legitimate sign ups", () => {
  it("email sign up with valid consent: account, one record, database time", async () => {
    const db = await withD6();
    const t0 = (await db.query("select now() as t")).rows[0].t;
    await signup(db, uid(1), META());
    const rows = await consents(db, uid(1));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ policy_version: "2026-10", accepted: true, source: "signup" });
    expect(new Date(rows[0].recorded_at).getTime()).toBeGreaterThanOrEqual(new Date(t0).getTime());
  });

  it("the profile the user then creates takes the server time and ignores the browser's values", async () => {
    const db = await withD6();
    await signup(db, uid(2), META());
    await createProfile(db, uid(2));
    const p = await profileConsent(db, uid(2));
    expect(p.privacy_consent).toBe(true);
    expect(new Date(p.privacy_consent_at).toISOString()).toBe(new Date((await consents(db, uid(2)))[0].recorded_at).toISOString());
  });

  it("email confirmation and later metadata edits change nothing", async () => {
    const db = await withD6();
    await signup(db, uid(3), META());
    const first = await consents(db, uid(3));
    await authAdmin(db, () => db.query("update auth.users set email_confirmed_at = now(), raw_user_meta_data = $2 where id = $1", [uid(3), META({ privacy_consent: false, privacy_policy_version: "1999" })]));
    expect(await consents(db, uid(3))).toEqual(first);
  });

  it("Google sign up with app metadata written after the identity: not blocked, no record (D9)", async () => {
    const db = await withD6();
    await signup(db, uid(4), JSON.stringify({ full_name: "G User" }), { provider: "google" });
    expect(await consents(db, uid(4))).toHaveLength(0);
    await createProfile(db, uid(4));
    expect(await profileConsent(db, uid(4))).toEqual({ privacy_consent: false, privacy_consent_at: null });
  });

  it("admin created email account: admin_attested, even though Auth writes app metadata after the insert (local failure 1)", async () => {
    const db = await withD6();
    await signup(db, uid(5), META(), { provider: "email", consent_source: "admin_attested" });
    expect((await consents(db, uid(5)))[0].source).toBe("admin_attested");
    await expect(signup(db, uid(6), JSON.stringify({}), { provider: "email", consent_source: "admin_attested" })).rejects.toThrow(/privacy consent is required/);
    expect(await count(db, "select count(*)::int n from auth.users where id = $1", [uid(6)])).toBe(0);
  });

  it("a sign up can't claim admin_attested through its own metadata", async () => {
    const db = await withD6();
    await signup(db, uid(7), META({ consent_source: "admin_attested" }));
    expect((await consents(db, uid(7)))[0].source).toBe("signup");
  });

  it("linking an email identity to an existing Google account: not checked, no record", async () => {
    const db = await withD6();
    await signup(db, uid(8), JSON.stringify({ full_name: "G" }), { provider: "google" });
    await authTxn(db, `insert into auth.identities (user_id, provider) values ('${uid(8)}', 'email');`);
    expect(await consents(db, uid(8))).toHaveLength(0);
  });

  it("an invalid sign up is refused when the identity is inserted, before Auth goes on (no confirmation email)", async () => {
    const db = await withD6();
    await db.exec("set role supabase_auth_admin; begin;");
    await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${uid(9)}', 'x@t.test', '{}');`);
    await expect(db.exec(`insert into auth.identities (user_id, provider) values ('${uid(9)}', 'email');`)).rejects.toThrow(/privacy consent is required/);
    await db.exec("rollback; reset role;");
    expect(await count(db, "select count(*)::int n from auth.users where id = $1", [uid(9)])).toBe(0);
  });

  it("consent removed from the details before commit: refused at commit, nothing kept", async () => {
    const db = await withD6();
    await expect(authTxn(db, `
      insert into auth.users (id, email, raw_user_meta_data) values ('${uid(10)}', 'y@t.test', ${lit(META())});
      insert into auth.identities (user_id, provider) values ('${uid(10)}', 'email');
      update auth.users set raw_user_meta_data = '{}' where id = '${uid(10)}';`)).rejects.toThrow(/privacy consent is required/);
    expect(await count(db, "select count(*)::int n from auth.users where id = $1", [uid(10)])).toBe(0);
    expect(await count(db, "select count(*)::int n from public.privacy_consents")).toBe(0);
  });
});

describe("D6: invalid consent fails safely", () => {
  const BAD = [
    ["consent missing", { privacy_consent: undefined }, /privacy consent is required/],
    ["consent false", { privacy_consent: false }, /privacy consent is required/],
    ['consent the string "true"', { privacy_consent: "true" }, /privacy consent is required/],
    ["consent 1", { privacy_consent: 1 }, /privacy consent is required/],
    ["consent null", { privacy_consent: null }, /privacy consent is required/],
    ["version missing", { privacy_policy_version: undefined }, /unsupported privacy policy version/],
    ["version empty", { privacy_policy_version: "" }, /unsupported privacy policy version/],
    ["version unsupported", { privacy_policy_version: "2025-01" }, /unsupported privacy policy version/],
    ["version wrong type", { privacy_policy_version: 202610 }, /unsupported privacy policy version/],
  ];
  it.each(BAD)("%s: refused, no account, no profile, no record", async (_n, o, msg) => {
    const db = await withD6();
    const users = await count(db, "select count(*)::int n from auth.users");
    await expect(signup(db, uid(20), META(o))).rejects.toThrow(msg);
    expect(await count(db, "select count(*)::int n from auth.users")).toBe(users);
    expect(await count(db, "select count(*)::int n from public.privacy_consents")).toBe(0);
    await expect(createProfile(db, uid(20))).rejects.toThrow();
    expect(await count(db, "select count(*)::int n from public.profiles where id = $1", [uid(20)])).toBe(0);
  });

  it("no metadata at all: refused", async () => {
    const db = await withD6();
    await expect(signup(db, uid(21), null)).rejects.toThrow(/privacy consent is required/);
  });
});

describe("D6: nobody but the trigger writes the record", () => {
  it.each(["anon", "authenticated"])("%s: select, insert, update, delete and truncate refused", async (role) => {
    const db = await withD6();
    await signup(db, uid(30), META());
    const who = role === "authenticated" ? uid(30) : null;
    for (const q of [
      "select * from public.privacy_consents",
      `insert into public.privacy_consents (user_id, policy_version, accepted) values ('${uid(30)}', '2026-10', true)`,
      "update public.privacy_consents set source = 'signup'",
      "delete from public.privacy_consents",
      "truncate public.privacy_consents",
    ]) await expect(as(db, role, who, () => db.query(q)), q).rejects.toThrow(/permission denied/);
    expect(await consents(db, uid(30))).toHaveLength(1);
  });

  it("service_role: read only (D12)", async () => {
    const db = await withD6();
    await signup(db, uid(31), META());
    expect((await as(db, "service_role", null, () => db.query("select count(*)::int n from public.privacy_consents"))).rows[0].n).toBe(1);
    for (const q of [
      `insert into public.privacy_consents (user_id, policy_version, accepted) values ('${uid(31)}', '2026-10', true)`,
      "update public.privacy_consents set source = 'signup'",
      "delete from public.privacy_consents",
      "truncate public.privacy_consents",
    ]) await expect(as(db, "service_role", null, () => db.query(q)), q).rejects.toThrow(/permission denied/);
  });

  it("even the table owner can't update, delete (account still exists) or truncate with normal SQL", async () => {
    const db = await withD6();
    await signup(db, uid(32), META());
    await expect(db.query("update public.privacy_consents set recorded_at = now() - interval '1 year'")).rejects.toThrow(/cannot be changed or deleted/);
    await expect(db.query("delete from public.privacy_consents where user_id = $1", [uid(32)])).rejects.toThrow(/cannot be changed or deleted/);
    await expect(db.query("truncate public.privacy_consents")).rejects.toThrow(/cannot be truncated/);
    expect(await consents(db, uid(32))).toHaveLength(1);
  });

  it("API roles can't run the recording function, and the lookup only returns the caller's own time", async () => {
    const db = await withD6();
    await signup(db, uid(33), META());
    for (const f of ["private.record_signup_consent()", "private.check_signup_consent()", "private.assert_signup_consent('{}')", `private.is_first_identity('${uid(33)}', '${uid(33)}')`]) {
      await expect(as(db, "authenticated", uid(33), () => db.query(`select ${f}`)), f).rejects.toThrow(/permission denied/);
    }
    expect((await as(db, "authenticated", uid(33), () => db.query("select private.my_consent_recorded_at() as t"))).rows[0].t).not.toBeNull();
    expect((await as(db, "authenticated", uid(34), () => db.query("select private.my_consent_recorded_at() as t"))).rows[0].t).toBeNull();
  });
});

describe("D6: account deletion still works (D8)", () => {
  it("removes the user, profile, shifts and consent record; other accounts untouched", async () => {
    const db = await withD6();
    await signup(db, uid(40), META()); await signup(db, uid(41), META());
    await createProfile(db, uid(40)); await createProfile(db, uid(41));
    await as(db, "authenticated", uid(40), () => db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1, '2026-10-12', '09:00', '17:00', 8, 12)", [uid(40)]));
    await deleteAccount(db, uid(40));
    for (const [t, c] of [["auth.users", "id"], ["public.profiles", "id"], ["public.shifts", "user_id"], ["public.privacy_consents", "user_id"]]) {
      expect(await count(db, `select count(*)::int n from ${t} where ${c} = $1`, [uid(40)]), t).toBe(0);
    }
    expect(await consents(db, uid(41))).toHaveLength(1);
  });

  it("existing accounts without a record still delete cleanly", async () => {
    const db = await withD6();
    await deleteAccount(db, USERS.free);
    expect(await count(db, "select count(*)::int n from public.profiles where id = $1", [USERS.free])).toBe(0);
  });

  it("the cascade exemption is what lets deletion through (without it, deletion fails)", async () => {
    const broken = UP.replace("if tg_op = 'DELETE' and pg_trigger_depth() > 1 then", "if false then");
    expect(broken).not.toBe(UP);
    const db = await withD6(broken);
    await signup(db, uid(42), META());
    await expect(deleteAccount(db, uid(42))).rejects.toThrow(/cannot be changed or deleted/);
  });

  it("works when the table owner is not a superuser and can't read auth at all (as close to Supabase as PGlite gets)", async () => {
    const db = await withD6();
    await db.exec(`create role table_owner_like nologin; grant usage on schema private to table_owner_like;
      alter table public.privacy_consents owner to table_owner_like;
      alter function private.block_consent_changes() owner to table_owner_like;`);
    await signup(db, uid(43), META());
    await deleteAccount(db, uid(43));
    expect(await consents(db, uid(43))).toHaveLength(0);
    expect(await count(db, "select count(*)::int n from auth.identities where user_id = $1", [uid(43)])).toBe(0);
  });
});

describe("D6: profiles", () => {
  it("users and service_role can't change consent; other fields, settings and billing protection still work", async () => {
    const db = await withD6();
    await signup(db, uid(50), META()); await createProfile(db, uid(50));
    const was = await profileConsent(db, uid(50));
    await as(db, "authenticated", uid(50), () => db.query("update public.profiles set privacy_consent = false, privacy_consent_at = null, first_name = 'Samuel' where id = $1", [uid(50)]));
    await as(db, "service_role", null, () => db.query("update public.profiles set privacy_consent = false, settings = settings || '{\"theme\":\"dark\"}' where id = $1", [uid(50)]));
    const row = (await db.query("select first_name, settings from public.profiles where id = $1", [uid(50)])).rows[0];
    expect(row.first_name).toBe("Samuel");
    expect(row.settings.theme).toBe("dark");
    expect(await profileConsent(db, uid(50))).toEqual(was);
    await as(db, "authenticated", uid(50), () => db.query("update public.profiles set settings = settings || '{\"zeroPlus\":true}' where id = $1", [uid(50)]));
    expect((await db.query("select settings from public.profiles where id = $1", [uid(50)])).rows[0].settings.zeroPlus).toBeUndefined();
  });

  it("existing profiles keep their values, are frozen, and get no invented consent rows", async () => {
    const legacy = (await (await before()).query("select id, privacy_consent, privacy_consent_at from public.profiles order by id")).rows;
    const db = await withD6();
    expect((await db.query("select id, privacy_consent, privacy_consent_at from public.profiles order by id")).rows).toEqual(legacy);
    expect(await count(db, "select count(*)::int n from public.privacy_consents")).toBe(0);
    await as(db, "authenticated", USERS.free, () => db.query("update public.profiles set privacy_consent = true, privacy_consent_at = now() where id = $1", [USERS.free]));
    const was = legacy.find((r) => r.id === USERS.free);
    expect(await profileConsent(db, USERS.free)).toEqual({ privacy_consent: was.privacy_consent, privacy_consent_at: was.privacy_consent_at });
  });
});

describe("D6: rollback and recovery", () => {
  it("Stage A: sign ups work without consent again; records kept, still immutable, still deleted with the account", async () => {
    const db = await withD6();
    await signup(db, uid(60), META());
    await db.exec(DOWN_STAGE_A);
    await signup(db, uid(61), JSON.stringify({ first_name: "Old client" }));
    expect(await count(db, "select count(*)::int n from auth.users where id = $1", [uid(61)])).toBe(1);
    expect(await consents(db, uid(60))).toHaveLength(1);
    await expect(db.query("update public.privacy_consents set source = 'signup'")).rejects.toThrow(/cannot be changed/);
    await deleteAccount(db, uid(60));
    expect(await consents(db, uid(60))).toHaveLength(0);
  });

  it("recovery after Stage A: re-adding the trigger restores enforcement", async () => {
    const db = await withD6();
    await db.exec(DOWN_STAGE_A);
    await db.exec(RECOVER);
    await expect(signup(db, uid(62), META({ privacy_consent: false }))).rejects.toThrow(/privacy consent is required/);
    await signup(db, uid(63), META());
    expect(await consents(db, uid(63))).toHaveLength(1);
  });

  it("full rollback: D6 gone (records deleted), behaviour as before D6, other data intact, deletion works", async () => {
    const db = await withD6();
    await signup(db, uid(64), META()); await createProfile(db, uid(64));
    const profiles = await count(db, "select count(*)::int n from public.profiles");
    await db.exec(DOWN_FULL);
    expect(await count(db, "select count(*)::int n from pg_tables where tablename = 'privacy_consents'")).toBe(0);
    expect(await count(db, "select count(*)::int n from pg_namespace where nspname = 'private'")).toBe(0);
    expect(await count(db, "select count(*)::int n from pg_trigger where tgname in ('on_auth_identity_created_check_consent', 'on_auth_identity_created_record_consent', 'protect_privacy_consent')")).toBe(0);
    expect(await count(db, "select count(*)::int n from public.profiles")).toBe(profiles);
    await signup(db, uid(65), JSON.stringify({ first_name: "x" }));
    await createProfile(db, uid(65));
    expect((await profileConsent(db, uid(65))).privacy_consent).toBe(true); // the app writes it again
    await deleteAccount(db, uid(64));
    expect(await count(db, "select count(*)::int n from public.profiles where id = $1", [uid(64)])).toBe(0);
  });

  it("re-applying after a full rollback works and enforces again", async () => {
    const db = await withD6();
    await db.exec(DOWN_FULL);
    await db.exec(UP);
    await expect(signup(db, uid(66), META({ privacy_policy_version: "x" }))).rejects.toThrow(/unsupported/);
    await signup(db, uid(67), META());
    expect(await consents(db, uid(67))).toHaveLength(1);
  });

  it("applying twice without a rollback fails as a whole and leaves the state intact", async () => {
    const db = await withD6();
    await signup(db, uid(68), META());
    await expect(db.exec(UP)).rejects.toThrow();
    await db.exec("rollback").catch(() => {});
    expect(await consents(db, uid(68))).toHaveLength(1);
    expect(await count(db, "select count(*)::int n from pg_trigger where tgname like 'on_auth_identity_created_%'")).toBe(2);
  });

  it("the migration's own self check rejects wrong grants", async () => {
    const broken = UP.replace("revoke all on public.privacy_consents from public, anon, authenticated, service_role;", "");
    await expect(withD6(broken)).rejects.toThrow(/grants are not as intended/);
  });
});

describe("D6: local Supabase check stays in sync", () => {
  it("scripts/d6-local/baseline.sql has the same tables as the test harness", () => {
    const harness = readFileSync(new URL("./harness.js", import.meta.url), "utf8");
    const baseline = readFileSync(new URL("../../scripts/d6-local/baseline.sql", import.meta.url), "utf8");
    const tables = harness.slice(harness.indexOf("create table public.profiles ("), harness.indexOf("`;", harness.indexOf("create table public.profiles (")));
    expect(baseline).toContain(tables.trim());
  });

  it("the verify script's simulated Google user fills the token columns Auth can't read as NULL (run 2 failure)", () => {
    const script = readFileSync(new URL("../../scripts/d6-local/verify.mjs", import.meta.url), "utf8");
    const insert = script.slice(script.indexOf("insert into auth.users (id, instance_id"), script.indexOf("returning id;", script.indexOf("insert into auth.users (id, instance_id")));
    for (const col of ["confirmation_token", "recovery_token", "email_change", "email_change_token_new"]) expect(insert, col).toContain(col);
    expect(script).toMatch(/Auth admin API can still list users/);
    expect(script).not.toMatch(/userByEmail|listUsers\(\{ perPage: 1000 \}\)/); // deletion checks read the database instead
  });

  it("the verify script never targets anything but a local API", () => {
    const script = readFileSync(new URL("../../scripts/d6-local/verify.mjs", import.meta.url), "utf8");
    expect(script).toMatch(/Refusing to run: API_URL is not local/);
    expect(script).not.toMatch(/jsvpkkvlnixehpixkkhs|zerocontract\.io/);
  });
});
