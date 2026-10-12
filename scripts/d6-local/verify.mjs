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
function psqlFails(sql) {
  try { psql(sql); return null; } catch (e) { return String(e.stderr || e.message); }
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
async function userByEmail(e) {
  const { data, error } = await service.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.find((u) => u.email === e) || null;
}
const consentRows = async (id) => {
  const { data, error } = await service.from("privacy_consents").select("*").eq("user_id", id);
  if (error) throw error;
  return data;
};

// 0. Schema: baseline, production migrations, D6 (LOCAL database only).
await check("apply baseline, production migrations and D6 to the local database", async () => {
  psql(read("scripts/d6-local/baseline.sql"));
  for (const m of ["20261006170000_zc101_server_authoritative_billing", "20261007120000_zc110_rls_hardening", "20261008154434_zc175_shift_timesheet", "20261008182514_auth_user_delete_cascade", "20261012140000_d6_privacy_consents"]) {
    psql(read(`supabase/migrations/${m}.sql`));
  }
  ok(psql("select count(*) from pg_trigger where tgname = 'on_auth_user_created_record_consent' and tgrelid = 'auth.users'::regclass") === "1", "auth.users trigger missing");
});

// 1. Sign ups through the real Supabase Auth server.
let userA;
await check("valid email sign up: account created, one consent record (source signup)", async () => {
  const { data, error } = await fresh().auth.signUp({ email: email("a"), password: PASSWORD, options: { data: meta() } });
  if (error) throw error;
  userA = data.user;
  const rows = await consentRows(userA.id);
  ok(rows.length === 1 && rows[0].source === "signup" && rows[0].policy_version === VERSION && rows[0].accepted, JSON.stringify(rows));
});
for (const [tag, o] of [["missing", { privacy_consent: undefined }], ["false", { privacy_consent: false }], ["string", { privacy_consent: "true" }], ["oldversion", { privacy_policy_version: "2025-01" }], ["noversion", { privacy_policy_version: undefined }]]) {
  await check(`invalid sign up (${tag}): refused by Supabase Auth, no account created`, async () => {
    const e = email(tag);
    const { data, error } = await fresh().auth.signUp({ email: e, password: PASSWORD, options: { data: meta(o) } });
    ok(error, `expected an error, got user ${data?.user?.id}`);
    ok(!(await userByEmail(e)), "an account was created");
  });
}

// 2. Profile consent protection, as the signed in user.
await check("profile insert ignores the browser's consent values; updates can't change consent", async () => {
  const client = fresh();
  const { error: se } = await client.auth.signInWithPassword({ email: email("a"), password: PASSWORD });
  if (se) throw new Error(`sign in: ${se.message} (local email confirmation must be off, the CLI default)`);
  const { data: p, error: ie } = await client.from("profiles").insert({ id: userA.id, first_name: "Sam", last_name: "", profession: "", privacy_consent: true, privacy_consent_at: "2001-01-01T00:00:00Z" }).select().single();
  if (ie) throw ie;
  const rec = (await consentRows(userA.id))[0];
  ok(p.privacy_consent === true && new Date(p.privacy_consent_at).getTime() === new Date(rec.recorded_at).getTime(), `profile consent ${JSON.stringify(p)}`);
  const { data: u, error: ue } = await client.from("profiles").update({ privacy_consent: false, privacy_consent_at: null, first_name: "Samuel" }).eq("id", userA.id).select().single();
  if (ue) throw ue;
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
  const { data, error } = await service.auth.admin.createUser({ email: email("admin"), password: PASSWORD, email_confirm: true, user_metadata: meta(), app_metadata: { consent_source: "admin_attested" } });
  if (error) throw error;
  const rows = await consentRows(data.user.id);
  ok(rows.length === 1 && rows[0].source === "admin_attested", JSON.stringify(rows));
});
await check("admin created account without consent details: refused, no account", async () => {
  const e = email("admin-noconsent");
  const { error } = await service.auth.admin.createUser({ email: e, password: PASSWORD, email_confirm: true });
  ok(error, "expected an error");
  ok(!(await userByEmail(e)), "an account was created");
});

// 5. Google: a real OAuth round trip isn't possible locally; simulated at the
// database level as the Supabase Auth role, exactly as Auth inserts it.
await check("Google user (simulated insert as supabase_auth_admin): created, no consent record", async () => {
  const id = psql(`set role supabase_auth_admin;
    insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email("google")}', '{"provider":"google","providers":["google"]}', '{"full_name":"G User"}', now(), now())
    returning id;`, { as: "supabase_admin" }).split(/\r?\n/).pop();
  ok(/^[0-9a-f-]{36}$/.test(id), `insert failed: ${id}`);
  ok((await consentRows(id)).length === 0, "a record was created for Google");
});

// 6. Account deletion through the real Auth admin API.
await check("account deletion: user, profile and consent record all removed", async () => {
  const { error } = await service.auth.admin.deleteUser(userA.id);
  if (error) throw error;
  ok(!(await userByEmail(email("a"))), "user still exists");
  ok((await consentRows(userA.id)).length === 0, "consent record left behind");
  const { data: prof } = await service.from("profiles").select("id").eq("id", userA.id);
  ok(prof.length === 0, "profile left behind");
});

// 7. Rollback Stage A and recovery.
await check("Stage A rollback: sign up without consent works again; recovery restores enforcement", async () => {
  psql(read("supabase/rollbacks/20261012140000_d6_privacy_consents.stage_a.down.sql"));
  const r1 = await fresh().auth.signUp({ email: email("stagea"), password: PASSWORD });
  ok(!r1.error, `after Stage A: ${r1.error?.message}`);
  psql(`create trigger on_auth_user_created_record_consent after insert on auth.users for each row execute function private.record_signup_consent();`);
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
  ok(!r.error, r.error?.message);
});
await check("re apply D6 after full rollback: enforced again", async () => {
  psql(read("supabase/migrations/20261012140000_d6_privacy_consents.sql"));
  const bad = await fresh().auth.signUp({ email: email("reapply-bad"), password: PASSWORD });
  ok(bad.error, "sign up without consent accepted after re apply");
  const good = await fresh().auth.signUp({ email: email("reapply-good"), password: PASSWORD, options: { data: meta() } });
  ok(!good.error && (await consentRows(good.data.user.id)).length === 1, good.error?.message || "no record");
});

const cli = execFileSync("npx", ["supabase@2", "--version"], { cwd: folder, encoding: "utf8", shell: process.platform === "win32" }).trim();
const summary = `D6 local Supabase check, ${new Date().toISOString()}\nSupabase CLI ${cli}, API ${API}, container ${container}\n\n${results.join("\n")}\n\n${results.length - failed} passed, ${failed} failed\n`;
writeFileSync("d6-local-results.txt", summary);
console.log(`\n${results.length - failed} passed, ${failed} failed. Written to d6-local-results.txt`);
process.exit(failed ? 1 : 0);
