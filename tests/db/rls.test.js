// ZC 110: Row level security. A signed in user can read and write only their
// own shifts, profile, push subscriptions, subscription and Zero usage.
// Signed out requests see and change nothing.
//
// The suite runs twice: against the policies exactly as they are live today,
// and with the ZC 110 hardening migration applied, so the hardening is
// proven not to change what users can do.
import { describe, it, expect, beforeAll } from "vitest";
import { freshDb, as, USERS } from "./harness.js";

const A = USERS.free; // the signed in user
const B = USERS.subscriber; // someone else
const HARDENING = "20261007120000_zc110_rls_hardening.sql";

const shift = (user, extra = {}) => ({ user_id: user, date: "2026-10-01", start_time: "09:00", end_time: "17:00", hours: 8, rate: 12.5, ...extra });

async function seed(db) {
  for (const u of [A, A, B]) {
    const s = shift(u);
    await db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1,$2,$3,$4,$5,$6)", [s.user_id, s.date, s.start_time, s.end_time, s.hours, s.rate]);
  }
  for (const u of [A, B]) await db.query("insert into public.push_subscriptions (user_id, subscription) values ($1, $2)", [u, JSON.stringify({ endpoint: `https://push.example/${u}` })]);
  await db.query("insert into public.zero_usage (user_id, month, count) values ($1, '2026-10', 3) on conflict do nothing", [A]);
}

const count = async (db, sql, params) => Number((await db.query(sql, params)).rows[0].n);
const asA = (db, fn) => as(db, "authenticated", A, fn);
const asAnon = (db, fn) => as(db, "anon", null, fn);
const ownerOf = async (db, id) => (await db.query("select user_id from public.shifts where id = $1", [id])).rows[0]?.user_id;
const firstShift = async (db, user) => (await db.query("select id from public.shifts where user_id = $1 order by id limit 1", [user])).rows[0].id;

/** Expect the statement to be refused or to touch no rows. */
async function denied(db, fn) {
  try {
    const res = await fn();
    expect(res.affectedRows ?? 0).toBe(0);
  } catch (e) {
    expect(String(e.code || e.message)).toMatch(/42501|row-level security|permission denied/);
  }
}

for (const variant of ["live policies", "after ZC 110 hardening"]) {
  describe(`RLS isolation: ${variant}`, () => {
    let db;
    beforeAll(async () => {
      db = await freshDb({ extraMigrations: variant === "live policies" ? [] : [HARDENING] });
      await seed(db);
    });

    describe("reading", () => {
      it("a user sees only their own shifts", async () => {
        const rows = await asA(db, async () => (await db.query("select user_id from public.shifts")).rows);
        expect(rows).toHaveLength(2);
        expect(rows.every((r) => r.user_id === A)).toBe(true);
      });

      it("a user sees only their own profile", async () => {
        const rows = await asA(db, async () => (await db.query("select id from public.profiles")).rows);
        expect(rows.map((r) => r.id)).toEqual([A]);
      });

      it("a user sees only their own push subscriptions, subscription and Zero usage", async () => {
        await asA(db, async () => {
          expect(await count(db, "select count(*) n from public.push_subscriptions where user_id <> $1", [A])).toBe(0);
          expect(await count(db, "select count(*) n from public.subscriptions where user_id <> $1", [A])).toBe(0);
          expect(await count(db, "select count(*) n from public.zero_usage where user_id <> $1", [A])).toBe(0);
        });
        await as(db, "authenticated", B, async () => {
          expect(await count(db, "select count(*) n from public.subscriptions")).toBe(1); // B's own row
        });
      });

      it("a signed out request sees nothing", async () => {
        for (const t of ["shifts", "profiles", "push_subscriptions", "subscriptions", "zero_usage"]) {
          const n = await asAnon(db, async () => {
            try {
              return await count(db, `select count(*) n from public.${t}`);
            } catch (e) {
              expect(String(e.message)).toMatch(/permission denied/);
              return 0;
            }
          });
          expect(n, t).toBe(0);
        }
      });
    });

    describe("writing someone else's data", () => {
      it("cannot create a shift for another user", async () => {
        const s = shift(B);
        await denied(db, () => asA(db, () => db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1,$2,$3,$4,$5,$6)", [s.user_id, s.date, s.start_time, s.end_time, s.hours, s.rate])));
        expect(await count(db, "select count(*) n from public.shifts where user_id = $1", [B])).toBe(1);
      });

      it("cannot edit, mark paid or delete another user's shift", async () => {
        const id = await firstShift(db, B);
        await asA(db, async () => {
          expect((await db.query("update public.shifts set rate = 99, paid = true where id = $1", [id])).affectedRows).toBe(0);
          expect((await db.query("delete from public.shifts where id = $1", [id])).affectedRows).toBe(0);
        });
        const { rows } = await db.query("select rate, paid from public.shifts where id = $1", [id]);
        expect(rows[0]).toEqual({ rate: "12.5", paid: false });
      });

      it("cannot move their own shift to another user", async () => {
        const id = await firstShift(db, A);
        await denied(db, () => asA(db, () => db.query("update public.shifts set user_id = $1 where id = $2", [B, id])));
        expect(await ownerOf(db, id)).toBe(A);
      });

      it("cannot create or edit another user's profile", async () => {
        await denied(db, () => asA(db, () => db.query("insert into public.profiles (id, first_name, last_name, profession) values ($1,'x','x','x')", [USERS.newUser])));
        await asA(db, async () => {
          expect((await db.query("update public.profiles set first_name = 'Hacked' where id = $1", [B])).affectedRows).toBe(0);
        });
        const { rows } = await db.query("select first_name from public.profiles where id = $1", [B]);
        expect(rows[0].first_name).toBe("T");
      });

      it("cannot read, add or remove another user's push subscription", async () => {
        await denied(db, () => asA(db, () => db.query("insert into public.push_subscriptions (user_id, subscription) values ($1, '{}')", [B])));
        await asA(db, async () => {
          expect((await db.query("delete from public.push_subscriptions where user_id = $1", [B])).affectedRows).toBe(0);
        });
        expect(await count(db, "select count(*) n from public.push_subscriptions where user_id = $1", [B])).toBe(1);
      });

      it("cannot write subscriptions or Zero usage at all, even their own", async () => {
        await denied(db, () => asA(db, () => db.query("insert into public.subscriptions (user_id, status) values ($1, 'active')", [A])));
        await denied(db, () => asA(db, () => db.query("update public.zero_usage set count = 0 where user_id = $1", [A])));
        await denied(db, () => asA(db, () => db.query("select public.consume_zero_question($1, '2026-10', 10)", [A])));
        expect(await count(db, "select count(*) n from public.subscriptions where user_id = $1", [A])).toBe(0);
        expect(await count(db, "select count n from public.zero_usage where user_id = $1", [A])).toBe(3);
      });

      it("a signed out request cannot write anything", async () => {
        const s = shift(A);
        await denied(db, () => asAnon(db, () => db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1,$2,$3,$4,$5,$6)", [s.user_id, s.date, s.start_time, s.end_time, s.hours, s.rate])));
        await denied(db, () => asAnon(db, () => db.query("update public.shifts set paid = true")));
        await denied(db, () => asAnon(db, () => db.query("delete from public.shifts")));
        await denied(db, () => asAnon(db, () => db.query("update public.profiles set first_name = 'x'")));
        expect(await count(db, "select count(*) n from public.shifts")).toBe(3);
      });
    });

    describe("own data still works", () => {
      it("a user can add, edit, mark paid and delete their own shifts", async () => {
        const s = shift(A, { date: "2026-10-05" });
        await asA(db, async () => {
          const { rows } = await db.query("insert into public.shifts (user_id, date, start_time, end_time, hours, rate) values ($1,$2,$3,$4,$5,$6) returning id", [s.user_id, s.date, s.start_time, s.end_time, s.hours, s.rate]);
          const id = rows[0].id;
          expect((await db.query("update public.shifts set paid = true, rate = 13 where id = $1", [id])).affectedRows).toBe(1);
          expect((await db.query("delete from public.shifts where id = $1", [id])).affectedRows).toBe(1);
        });
      });

      it("a user can update their own profile and push subscriptions", async () => {
        await asA(db, async () => {
          expect((await db.query("update public.profiles set first_name = 'Ibrahim' where id = $1", [A])).affectedRows).toBe(1);
          expect((await db.query("delete from public.push_subscriptions where user_id = $1", [A])).affectedRows).toBe(1);
          expect((await db.query("insert into public.push_subscriptions (user_id, subscription) values ($1, '{\"endpoint\":\"x\"}')", [A])).affectedRows).toBe(1);
        });
      });

      it("a new user can create their own profile after sign up", async () => {
        await as(db, "authenticated", USERS.newUser, async () => {
          expect((await db.query("insert into public.profiles (id, first_name, last_name, profession) values ($1,'N','U','')", [USERS.newUser])).affectedRows).toBe(1);
        });
      });
    });
  });
}

describe("ZC 110 hardening specifics", () => {
  let db;
  beforeAll(async () => {
    db = await freshDb({ extraMigrations: [HARDENING] });
  });

  it("is idempotent: running it again leaves the same 8 policies and grants", async () => {
    const snapshot = async () => (await db.query(`
      select c.relname, p.polname, p.polcmd, pg_get_expr(p.polqual, p.polrelid) q, pg_get_expr(p.polwithcheck, p.polrelid) w
      from pg_policy p join pg_class c on c.oid = p.polrelid
      where c.relname in ('profiles', 'shifts', 'push_subscriptions') order by 1, 2`)).rows;
    const before = await snapshot();
    const { readFileSync } = await import("node:fs");
    await db.exec(readFileSync(new URL(`../../supabase/migrations/${HARDENING}`, import.meta.url), "utf8"));
    expect(await snapshot()).toEqual(before);
    expect(before).toHaveLength(8);
  });

  it("removes anon table privileges on user tables", async () => {
    for (const t of ["profiles", "shifts", "push_subscriptions"]) {
      const { rows } = await db.query("select has_table_privilege('anon', $1, 'select,insert,update,delete') p", [`public.${t}`]);
      expect(rows[0].p, t).toBe(false);
    }
  });

  it("scopes every user table policy to authenticated with an explicit check on updates", async () => {
    const { rows } = await db.query(`
      select c.relname t, p.polname, p.polcmd, (select array_agg(rolname::text) from pg_roles where oid = any(p.polroles)) roles, p.polwithcheck is not null has_check
      from pg_policy p join pg_class c on c.oid = p.polrelid
      where c.relname in ('profiles', 'shifts', 'push_subscriptions')`);
    expect(rows.length).toBe(8);
    for (const r of rows) {
      expect(r.roles, r.polname).toEqual(["authenticated"]);
      if (r.polcmd === "w" || r.polcmd === "*" || r.polcmd === "a") expect(r.has_check, r.polname).toBe(true);
    }
  });
});
