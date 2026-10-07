// ZC 121: offline shifts upload with a client generated id. Under the real
// policies (live, and after the ZC 110 hardening) that insert:
//   * works for the signed in user's own shift,
//   * is refused for another user's id or user_id,
//   * fails with 23505 on a retry instead of creating a second copy,
//   * never changes an existing shift (insert, not upsert).
// No schema or policy change is needed.
import { describe, it, expect, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { freshDb, as, USERS } from "./harness.js";

const A = USERS.free;
const B = USERS.subscriber;
const HARDENING = "20261007120000_zc110_rls_hardening.sql";
const insert = (db, id, user, start = "09:00") =>
  db.query("insert into public.shifts (id, user_id, date, start_time, end_time, hours, rate) values ($1, $2, '2026-10-09', $3, '17:00', 8, 12.5)", [id, user, start]);
const asA = (db, fn) => as(db, "authenticated", A, fn);

for (const variant of ["live policies", "after ZC 110 hardening"]) {
  describe(`offline sync inserts: ${variant}`, () => {
    let db;
    beforeAll(async () => {
      db = await freshDb({ extraMigrations: variant === "live policies" ? [] : [HARDENING] });
    });

    it("a user can save their own shift with a client generated id", async () => {
      const id = randomUUID();
      await asA(db, () => insert(db, id, A));
      expect((await db.query("select user_id from public.shifts where id = $1", [id])).rows).toEqual([{ user_id: A }]);
    });

    it("a retry with the same id fails as a duplicate and leaves one row", async () => {
      const id = randomUUID();
      await asA(db, () => insert(db, id, A));
      const err = await asA(db, () => insert(db, id, A, "10:00")).then(() => null, (e) => e);
      expect(err?.code).toBe("23505");
      const rows = (await db.query("select start_time from public.shifts where id = $1", [id])).rows;
      expect(rows).toHaveLength(1);
      expect(String(rows[0].start_time)).toMatch(/^09:00/); // not overwritten
    });

    it("can't save a shift for someone else", async () => {
      const err = await asA(db, () => insert(db, randomUUID(), B)).then(() => null, (e) => e);
      expect(String(err?.code || err?.message)).toMatch(/42501|row-level security/);
    });

    it("can't use an id that belongs to someone else's shift to change or reveal it", async () => {
      const theirs = randomUUID();
      await insert(db, theirs, B); // as the database owner, outside RLS
      const err = await asA(db, () => insert(db, theirs, A)).then(() => null, (e) => e);
      expect(err).not.toBeNull(); // duplicate or refused; never an overwrite
      expect((await db.query("select user_id from public.shifts where id = $1", [theirs])).rows).toEqual([{ user_id: B }]);
    });

    it("signed out, nothing can be saved", async () => {
      const err = await as(db, "anon", null, () => insert(db, randomUUID(), A)).then(() => null, (e) => e);
      expect(err).not.toBeNull();
    });
  });
}
