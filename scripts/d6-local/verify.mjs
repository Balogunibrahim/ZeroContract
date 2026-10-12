#!/usr/bin/env node
// D6 check against a REAL local Supabase (Docker). Never points at production.
//
// Usage (see docs/security/d6-privacy-consent.md, "Local Supabase check"):
//   1. In an EMPTY folder outside the repo:  npx supabase@2 init  &&  npx supabase@2 start
//   2. From the repo:  node scripts/d6-local/verify.mjs <path to that folder>
//
// It applies the baseline, the production migrations and D6 to the LOCAL
// database, then exercises the real Supabase Auth server: sign ups (valid and
// invalid), profile consent protection, table permissions, an admin attested
// account, account deletion, Stage A rollback and recovery, the export, and
// the full rollback and re apply. Results go to d6-local-results.txt.
// Failed API calls are reported with name, status, code and message, plus
// the matching error lines from the local Auth and database logs (emails,
// tokens and keys redacted).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const folder = process.argv[2];
if (!folder) { console.error("Usage: node scripts/d6-local/verify.mjs <folder where `supabase start` ran>"); process.exit(2); }
const repo = (p) => new URL(`../../${p}`, import.meta.url);
const read = (p) => readFileSync(repo(p), "utf8");

// Local stack details from the Supabase CLI (local keys only).
const status = Object.fromEntries(
  execFileSync("npx", ["supabase@2", "status", "-o", "env"], { cwd: folder, encoding: "utf8", shell: process.platform === "win32" })
    .split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const API = status.API_URL;
const ANON = status.ANON_KEY || status.PUBLISHABLE_KEY;
const SERVICE = status.SERVICE_ROLE_KEY || status.SECRET_KEY;
if (!API || !/127\.0\.0\.1|localhost/.test(API)) { console.error(`Refusing to run: API_URL is not local (${API})`); process.exit(2); }

const container = execFileSync("docker", ["ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"], { encoding: "utf8" }).trim().split(/\r?\n/)[0];
if (!container) { console.error("No supabase_db_ container running. Run `npx supabase@2 start` first."); process.exit(2); }

function psql(sql, { as = "postgres" } = {}) {
  return execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", as, "-d", "postgres", "-At"], { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
function psqlFails(sql, opts) {
  try { psql(sql, opts); return null; } catch (e) { return String(e.stderr || e.message); }
}

// Never print secrets: redact JWTs, API keys, emails and passwords.
const redact = (t) => String(t)
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<jwt>")
  .replace(/sb_(publishable|secret)_[\w-]+/g, "<key>")
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
  .replace(/local-test-Password-1/g, "<password>");
// A Supabase error (Auth, PostgREST or thrown) as one readable line.
function describe(err) {
  if (!err) return "no error object";
  const parts = [];
  for (const k of ["name", "status", "code", "message", "details", "hint"]) {
    const v = err[k];
    if (v !== undefined && v !== null && v !== "") parts.push(`${k}=${typeof v === "string" ? v : JSON.stringify(v)}`);
  }
  if (!parts.length || /message=\{\}/.test(parts.join(" "))) parts.push(`raw=${JSON.stringify(err, Object.getOwnPropertyNames(err))}`);
  return redact(parts.join(" "));
}
// Recent error lines from the local Auth and database containers.
const startedAt = new Date();
function recentErrorLogs(sinceDate = startedAt) {
  const since = sinceDate.toISOString();
  const out = [];
  for (const name of [container.replace("supabase_db_", "supabase_auth_"), container]) {
    try {
      const logs = execFileSync("docker", ["logs", "--since", since, name], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 20 * 1024 * 1024 });
      const lines = logs.split(/\r?\n/).filter((l) => /ERROR|"level":"error"|level=error|FATAL|panic/i.test(l)).slice(-8);
      if (lines.length) out.push(`[${name}]`, ...lines.map((l) => "  " + redact(l).slice(0, 400)));
    } catch (e) {
      out.push(`[${name}] logs unavailable: ${redact(String(e.message).split("\n")[0])}`);
    }
  }
  return out.join("\n");
}
// Throw a Supabase error with its details and the matching log lines.
async function must(promise, what) {
  const t0 = new Date(Date.now() - 1000);
  const res = await promise;
  if (res?.error) {
    await new Promise((r) => setTimeout(r, 500)); // let the containers flush their logs
    throw new Error(`${what}: ${describe(res.error)}\n${recentErrorLogs(t0)}`);
  }
  return res.data;
}

const results = [];
let failed = 0;
async function check(name, fn) {
  try { await fn(); results.push(`PASS  ${name}`); }
  catch (e) { failed++; results.push(`FAIL  ${name}\n      ${e.message}`); }
  console.log(results.at(-1));
}
const ok = (c, m) => { if (!c) throw new Error(m); };

const service = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const fresh = () => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const email = (tag) => `d6-${tag}-${stamp}@example.com`; // local mail catcher only
const PASSWORD = "local-test-Password-1";
const VERSION = "2026-10"; // must match src/services/authService.js PRIVACY_POLICY_VERSION
const meta = (o = {}) => ({ first_name: "Sam", tax_region: "scotland", privacy_consent: true, privacy_policy_version: VERSION, ...o });
// Does an account exist? Read straight from the local database, so the
// answer never depends on the Auth server's list endpoint.
function accountExists(e) {
  return psql(`select count(*) from auth.users where lower(email) = lower('${e}')`, { as: "supabase_admin" }) !== "0";
}
// Counts left behind for one user id, read straight from the database.
function leftovers(id) {
  const q = (t, c) => Number(psql(`select count(*) from ${t} where ${c} = '${id}'`, { as: "supabase_admin" }));
  return { user: q("auth.users", "id"), identities: q("auth.identities", "user_id"), profiles: q("public.profiles", "id"), consents: q("public.privacy_consents", "user_id") };
}
const consentRows = async (id) => must(service.from("privacy_consents").select("*").eq("user_id", id), "read privacy_consents as service_role");

// 0. Schema: baseline, production migrations, D6 (LOCAL database only).
await check("apply baseline, production migrations and D6 to the local database", async () => {
  psql(read("scripts/d6-local/baseline.sql"));
  for (const m of ["20261006170000_zc101_server_authoritative_billing", "20261007120000_zc110_rls_hardening", "20261008154434_zc175_shift_timesheet", "20261008182514_auth_user_delete_cascade", "20261012140000_d6_privacy_consents"]) {
    psql(read(`supabase/migrations/${m}.sql`));
  }
  ok(psql("select count(*) from pg_trigger where tgname like 'on_auth_identity_created_%' and tgrelid = 'auth.identities'::regclass") === "2", "auth.identities triggers missing");
});

// Diagnostic: what Supabase Auth actually writes, in what order, when it
// creates an account (sign up and admin createUser). Temporary logging
// triggers record only the operation and which app metadata keys exist.
await check("diagnostic: order in which Supabase Auth writes users, identities and app metadata", async () => {
  psql(`create table public.d6_diag (seq bigserial, op text, tbl text, provider text, app_keys text, has_consent_source boolean);
    create function public.d6_diag_log() returns trigger language plpgsql security definer set search_path = '' as $f$
    begin
      if tg_table_name = 'users' then
        insert into public.d6_diag (op, tbl, app_keys, has_consent_source)
        values (tg_op, 'users', coalesce((select string_agg(k, ',') from jsonb_object_keys(coalesce(new.raw_app_meta_data, '{}'::jsonb)) k), ''), new.raw_app_meta_data ? 'consent_source');
      else
        insert into public.d6_diag (op, tbl, provider) values (tg_op, 'identities', new.provider);
      end if;
      return new;
    end $f$;
    create trigger d6_diag_users after insert or update on auth.users for each row execute function public.d6_diag_log();
    create trigger d6_diag_identities after insert on auth.identities for each row execute function public.d6_diag_log();`, { as: "supabase_admin" });
  try {
    await must(fresh().auth.signUp({ email: email("diag-signup"), password: PASSWORD, options: { data: meta() } }), "diagnostic sign up");
    psql("insert into public.d6_diag (op, tbl) values ('---', 'admin createUser below')", { as: "supabase_admin" });
    await must(service.auth.admin.createUser({ email: email("diag-admin"), password: PASSWORD, email_confirm: true, user_metadata: meta(), app_metadata: { consent_source: "admin_attested" } }), "diagnostic admin createUser");
    const rows = psql("select seq || ' ' || op || ' ' || tbl || coalesce(' provider=' || provider, '') || coalesce(' app_keys=[' || app_keys || ']', '') || coalesce(' consent_source=' || has_consent_source, '') from public.d6_diag order by seq", { as: "supabase_admin" });
    console.log(rows.split(/\r?\n/).map((l) => "      " + l).join("\n"));
    results.push("      " + rows.split(/\r?\n/).join("\n      "));
  } finally {
    psql("drop trigger if exists d6_diag_users on auth.users; drop trigger if exists d6_diag_identities on auth.identities; drop function if exists public.d6_diag_log(); drop table if exists public.d6_diag;", { as: "supabase_admin" });
  }
});

// 1. Sign ups through the real Supabase Auth server.
let userA;
await check("valid email sign up: account created, one consent record (source signup)", async () => {
  const data = await must(fresh().auth.signUp({ email: email("a"), password: PASSWORD, options: { data: meta() } }), "sign up");
  userA = data.user;
  const rows = await consentRows(userA.id);
  ok(rows.length === 1 && rows[0].source === "signup" && rows[0].policy_version === VERSION && rows[0].accepted, JSON.stringify(rows));
});
for (const [tag, o] of [["missing", { privacy_consent: undefined }], ["false", { privacy_consent: false }], ["string", { privacy_consent: "true" }], ["oldversion", { privacy_policy_version: "2025-01" }], ["noversion", { privacy_policy_version: undefined }]]) {
  await check(`invalid sign up (${tag}): refused by Supabase Auth, no account created`, async () => {
    const e = email(tag);
    const { data, error } = await fresh().auth.signUp({ email: e, password: PASSWORD, options: { data: meta(o) } });
    ok(error, `expected an error, got user ${data?.user?.id}`);
    results.push(`      refused with: ${describe(error)}`);
    ok(!accountExists(e), "an account was created");
  });
}

// 2. Profile consent protection, as the signed in user.
await check("profile insert ignores the browser's consent values; updates can't change consent", async () => {
  const client = fresh();
  await must(client.auth.signInWithPassword({ email: email("a"), password: PASSWORD }), "sign in (local email confirmation must be off, the CLI default)");
  const p = await must(client.from("profiles").insert({ id: userA.id, first_name: "Sam", last_name: "", profession: "", privacy_consent: true, privacy_consent_at: "2001-01-01T00:00:00Z" }).select().single(), "profile insert");
  const rec = (await consentRows(userA.id))[0];
  ok(p.privacy_consent === true && new Date(p.privacy_consent_at).getTime() === new Date(rec.recorded_at).getTime(), `profile consent ${JSON.stringify(p)}`);
  const u = await must(client.from("profiles").update({ privacy_consent: false, privacy_consent_at: null, first_name: "Samuel" }).eq("id", userA.id).select().single(), "profile update");
  ok(u.first_name === "Samuel" && u.privacy_consent === true && u.privacy_consent_at !== null, `after update ${JSON.stringify(u)}`);
  const { error: re } = await client.from("privacy_consents").select("*");
  ok(re && /permission denied/i.test(re.message), `user read of privacy_consents: ${re?.message || "allowed"}`);
  const { error: we } = await client.from("privacy_consents").insert({ user_id: userA.id, policy_version: VERSION, accepted: true });
  ok(we, "user insert allowed");
});

// 3. service_role is read only on the consent table.
await check("service_role: can read, cannot insert, update or delete consent records", async () => {
  ok((await consentRows(userA.id)).length === 1, "read failed");
  const ins = await service.from("privacy_consents").insert({ user_id: userA.id, policy_version: VERSION, accepted: true });
  const upd = await service.from("privacy_consents").update({ source: "signup" }).eq("user_id", userA.id);
  const del = await service.from("privacy_consents").delete().eq("user_id", userA.id);
  ok(ins.error && upd.error && del.error, `insert ${ins.error?.message} / update ${upd.error?.message} / delete ${del.error?.message}`);
  ok((await consentRows(userA.id)).length === 1, "record changed");
});
await check("database owner (postgres): update and delete refused by the immutability trigger", async () => {
  ok(/cannot be changed or deleted/.test(psqlFails(`update public.privacy_consents set source = 'signup' where user_id = '${userA.id}'`) || ""), "owner update allowed");
  ok(/cannot be changed or deleted/.test(psqlFails(`delete from public.privacy_consents where user_id = '${userA.id}'`) || ""), "owner delete allowed");
});

// 4. Admin attested account (trusted process).
await check("admin created account with the attested process: recorded as admin_attested", async () => {
  const data = await must(service.auth.admin.createUser({ email: email("admin"), password: PASSWORD, email_confirm: true, user_metadata: meta(), app_metadata: { consent_source: "admin_attested" } }), "admin createUser");
  const rows = await consentRows(data.user.id);
  ok(rows.length === 1 && rows[0].source === "admin_attested", JSON.stringify(rows));
});
await check("admin created account without consent details: refused, no account", async () => {
  const e = email("admin-noconsent");
  const { error } = await service.auth.admin.createUser({ email: e, password: PASSWORD, email_confirm: true });
  ok(error, "expected an error");
  results.push(`      refused with: ${describe(error)}`);
  ok(!accountExists(e), "an account was created");
});

// 5. Google: a real OAuth round trip isn't possible locally. Simulated at the
// database level as the Supabase Auth role, in Auth's real order (user row
// without app metadata, then the identity, then app metadata), in one
// transaction. The diagnostic step above shows that order for email.
let googleId;
await check("Google user (simulated in Auth's real order as supabase_auth_admin): created, no consent record", async () => {
  const out = psql(`begin; set local role supabase_auth_admin;
    -- Token columns default to NULL in auth.users, but Auth always writes ''.
    -- A NULL there makes Auth's user list fail with 500 "{}" (seen in run 2).
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email("google")}', '{"full_name":"G User"}', now(), now(),
      '', '', '', '', '', '', '', '')
    returning id;
    commit;`, { as: "supabase_admin" });
  googleId = out.split(/\r?\n/).find((l) => /^[0-9a-f-]{36}$/.test(l));
  ok(googleId, `insert failed: ${redact(out)}`);
  psql(`begin; set local role supabase_auth_admin;
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values ('${googleId}', '${googleId}', '{"sub":"g"}', 'google', now(), now());
    update auth.users set raw_app_meta_data = '{"provider":"google","providers":["google"]}' where id = '${googleId}';
    commit;`, { as: "supabase_admin" });
  ok((await consentRows(googleId)).length === 0, "a record was created for Google");
});
await check("Auth admin API can still list users (no test row breaks Auth)", async () => {
  const nulls = psql(`select count(*) from auth.users where confirmation_token is null or recovery_token is null or email_change is null or email_change_token_new is null`, { as: "supabase_admin" });
  ok(nulls === "0", `${nulls} user row(s) with NULL token columns (Auth can't load those)`);
  await must(service.auth.admin.listUsers({ page: 1, perPage: 50 }), "admin listUsers");
});

// 6. Account deletion. First a direct probe as the Auth role (rolled back),
// so a database error is visible even if the API hides it; then the API.
await check("account deletion probe (SQL as supabase_auth_admin, rolled back): no database error", async () => {
  const err = psqlFails(`begin; set local role supabase_auth_admin; delete from auth.users where id = '${userA.id}'; rollback;`, { as: "supabase_admin" });
  ok(!err, `database refused the delete: ${redact(err)}`);
});
await check("account deletion through the Auth admin API: user, profile, identity and consent record all removed", async () => {
  const before = leftovers(userA.id);
  ok(before.user === 1 && before.identities === 1 && before.profiles === 1 && before.consents === 1, `unexpected starting state ${JSON.stringify(before)}`);
  await must(service.auth.admin.deleteUser(userA.id), "step 1, admin deleteUser");
  const after = leftovers(userA.id);
  ok(Object.values(after).every((n) => n === 0), `step 2, rows left in the database: ${JSON.stringify(after)}`);
  const { error } = await service.auth.admin.getUserById(userA.id);
  ok(error && (error.status === 404 || /not.?found/i.test(error.message)), `step 3, Auth still returns the user: ${describe(error)}`);
});

// 7. Rollback Stage A and recovery.
await check("Stage A rollback: sign up without consent works again; recovery restores enforcement", async () => {
  psql(read("supabase/rollbacks/20261012140000_d6_privacy_consents.stage_a.down.sql"));
  const r1 = await fresh().auth.signUp({ email: email("stagea"), password: PASSWORD });
  ok(!r1.error, `after Stage A: ${describe(r1.error)}`);
  psql(`create trigger on_auth_identity_created_check_consent after insert on auth.identities for each row execute function private.check_signup_consent();
    create constraint trigger on_auth_identity_created_record_consent after insert on auth.identities deferrable initially deferred for each row execute function private.record_signup_consent();`);
  const r2 = await fresh().auth.signUp({ email: email("recovered"), password: PASSWORD });
  ok(r2.error, "after recovery a sign up without consent was accepted");
});

// 8. Export, full rollback, re apply.
await check("export before full rollback: every record exported (CSV, inside the local container)", async () => {
  const n = psql("select count(*) from public.privacy_consents");
  psql(`\\copy (select user_id, policy_version, accepted, source, recorded_at from public.privacy_consents order by recorded_at) to '/tmp/privacy_consents_export.csv' csv header`);
  const lines = execFileSync("docker", ["exec", container, "sh", "-c", "wc -l < /tmp/privacy_consents_export.csv"], { encoding: "utf8" }).trim();
  ok(Number(lines) === Number(n) + 1, `exported ${lines} lines for ${n} records`);
  execFileSync("docker", ["exec", container, "rm", "-f", "/tmp/privacy_consents_export.csv"]);
});
await check("full rollback: D6 removed, sign up without consent works, app writes profile consent again", async () => {
  psql(read("supabase/rollbacks/20261012140000_d6_privacy_consents.down.sql"));
  ok(psql("select count(*) from pg_tables where tablename = 'privacy_consents'") === "0", "table still there");
  const r = await fresh().auth.signUp({ email: email("full"), password: PASSWORD });
  ok(!r.error, describe(r.error));
});
await check("re apply D6 after full rollback: enforced again", async () => {
  psql(read("supabase/migrations/20261012140000_d6_privacy_consents.sql"));
  const bad = await fresh().auth.signUp({ email: email("reapply-bad"), password: PASSWORD });
  ok(bad.error, "sign up without consent accepted after re apply");
  const good = await fresh().auth.signUp({ email: email("reapply-good"), password: PASSWORD, options: { data: meta() } });
  ok(!good.error, describe(good.error));
  ok((await consentRows(good.data.user.id)).length === 1, "no record");
});

const cli = execFileSync("npx", ["supabase@2", "--version"], { cwd: folder, encoding: "utf8", shell: process.platform === "win32" }).trim();
const summary = `D6 local Supabase check, ${new Date().toISOString()}\nSupabase CLI ${cli}, API ${API}, container ${container}\n\n${results.join("\n")}\n\n${results.length - failed} passed, ${failed} failed\n`;
writeFileSync("d6-local-results.txt", summary);
console.log(`\n${results.length - failed} passed, ${failed} failed. Written to d6-local-results.txt`);
process.exit(failed ? 1 : 0);
