// ZC 113 end to end: the delete-account handler against a database built
// from the real migrations. deleteUser does what auth.admin.deleteUser does
// to public data: removes the auth.users row, and the cascades do the rest.
import { describe, it, expect, beforeEach } from "vitest";
import { freshDb, as, USERS, londonMonth } from "./harness.js";
import { handleDeleteAccount } from "../../supabase/functions/_shared/deleteAccount.ts";

const MIGRATIONS = ["20261007120000_zc110_rls_hardening.sql", "20261008154434_zc175_shift_timesheet.sql", "20261008182514_auth_user_delete_cascade.sql"];
const OWNED = [["profiles", "id"], ["shifts", "user_id"], ["push_subscriptions", "user_id"], ["subscriptions", "user_id"], ["zero_usage", "user_id"]];
const ME = USERS.subscriber;
const OTHER = USERS.heavyUser;

async function seed(db, id) {
  await db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1, '2026-10-01', '09:00', '17:00', 8, 12.5), ($1, '2026-10-03', '22:00', '06:00', 8, 14)", [id]);
  await db.query("insert into public.push_subscriptions (user_id, subscription) values ($1, $2)", [id, JSON.stringify({ endpoint: `https://push.example/${id}` })]);
  await db.query("insert into public.zero_usage (user_id, month, count) values ($1, $2, 2) on conflict do nothing", [id, londonMonth()]);
}

async function rowsFor(db, id) {
  const out = {};
  for (const [t, c] of OWNED) out[t] = (await db.query(`select count(*)::int n from public.${t} where ${c} = $1`, [id])).rows[0].n;
  return out;
}

async function orphans(db) {
  let n = 0;
  for (const [t, c] of OWNED) n += (await db.query(`select count(*)::int n from public.${t} x where not exists (select 1 from auth.users u where u.id = x.${c})`)).rows[0].n;
  return n;
}

function deps(db, cancelled = []) {
  const tokens = { "token-me": ME, "token-other": OTHER };
  return {
    getUser: async (h) => {
      const id = tokens[(h || "").replace(/^Bearer /, "")];
      if (!id) return null;
      const { rows } = await db.query("select id from auth.users where id = $1", [id]);
      return rows[0] ? { id } : null;
    },
    getBilling: async (uid) => (await db.query("select status, stripe_subscription_id from public.subscriptions where user_id = $1", [uid])).rows[0] ?? null,
    cancelSubscription: async (sub) => { cancelled.push(sub); return "canceled"; },
    deleteUser: async (uid) => { await db.query("delete from auth.users where id = $1", [uid]); },
    log: () => {},
  };
}

const post = (token, body = { confirm: true }) =>
  new Request("https://x.test/delete-account", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });

describe("ZC 113: deleting your account removes all of your data and nobody else's", () => {
  let db;
  beforeEach(async () => {
    db = await freshDb({ extraMigrations: MIGRATIONS });
    await seed(db, ME);
    await seed(db, OTHER);
  });

  it("d to g. profile, shifts, push subscriptions, subscription and usage all go; no orphans", async () => {
    expect(await rowsFor(db, ME)).toEqual({ profiles: 1, shifts: 2, push_subscriptions: 1, subscriptions: 1, zero_usage: 1 });
    const cancelled = [];
    const res = await handleDeleteAccount(post("token-me"), deps(db, cancelled));
    expect(res.status).toBe(200);
    expect(await rowsFor(db, ME)).toEqual({ profiles: 0, shifts: 0, push_subscriptions: 0, subscriptions: 0, zero_usage: 0 });
    expect((await db.query("select 1 from auth.users where id = $1", [ME])).rows).toHaveLength(0);
    expect(await orphans(db)).toBe(0);
    expect(cancelled).toEqual(["sub_REAL"]); // the seeded Zero+ subscriber is cancelled first
  });

  it("b. another user's id in the body changes nothing about who is deleted", async () => {
    const before = await rowsFor(db, OTHER);
    await handleDeleteAccount(post("token-me", { confirm: true, userId: OTHER, user_id: OTHER }), deps(db));
    expect(await rowsFor(db, OTHER)).toEqual(before);
    expect((await db.query("select 1 from auth.users where id = $1", [OTHER])).rows).toHaveLength(1);
  });

  it("c. an unauthenticated request deletes nothing", async () => {
    const res = await handleDeleteAccount(post(null), deps(db));
    expect(res.status).toBe(401);
    expect((await rowsFor(db, ME)).profiles).toBe(1);
  });

  it("a signed in client cannot delete an Auth user directly", async () => {
    await expect(as(db, "authenticated", ME, () => db.query("delete from auth.users where id = $1", [ME]))).rejects.toThrow(/permission denied/);
    await expect(as(db, "anon", null, () => db.query("delete from auth.users where id = $1", [OTHER]))).rejects.toThrow(/permission denied/);
    expect((await rowsFor(db, ME)).profiles).toBe(1);
  });
});
