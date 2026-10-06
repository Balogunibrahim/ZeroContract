import { describe, it, expect, beforeAll } from "vitest";
import { freshDb, as, settingsOf, USERS, londonMonth } from "./harness.js";

const ALL_BILLING = { zeroPlus: true, zeroPlusStatus: "active", stripeCustomerId: "cus_ATTACK", stripeSubscriptionId: "sub_ATTACK" };

describe("ZC 101 migration: backfill keeps existing state", () => {
  let db;
  beforeAll(async () => { db = await freshDb(); });

  it("keeps the legitimate Stripe subscriber on Zero+", async () => {
    const { rows } = await db.query("select * from public.subscriptions where user_id = $1", [USERS.subscriber]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "active", stripe_customer_id: "cus_REAL", stripe_subscription_id: "sub_REAL" });
    expect((await settingsOf(db, USERS.subscriber)).zeroPlus).toBe(true);
  });

  it("does not create a subscription for a self granted flag, and clears the display flag", async () => {
    const { rows } = await db.query("select 1 from public.subscriptions where user_id = $1", [USERS.fakePlus]);
    expect(rows).toHaveLength(0);
    expect((await settingsOf(db, USERS.fakePlus)).zeroPlus).toBe(false);
  });

  it("carries over this month's free question count", async () => {
    const { rows } = await db.query("select count from public.zero_usage where user_id = $1 and month = $2", [USERS.heavyUser, londonMonth()]);
    expect(rows[0]?.count).toBe(7);
  });

  it("leaves free users without a subscription row", async () => {
    const { rows } = await db.query("select 1 from public.subscriptions where user_id = $1", [USERS.free]);
    expect(rows).toHaveLength(0);
  });
});

describe("ZC 101: a free user cannot make themselves Zero+", () => {
  let db;
  beforeAll(async () => { db = await freshDb(); });

  it("strips Stripe controlled keys from a direct profile update", async () => {
    await as(db, "authenticated", USERS.free, () =>
      db.query("update public.profiles set settings = settings || $1::jsonb where id = $2", [JSON.stringify(ALL_BILLING), USERS.free]),
    );
    const s = await settingsOf(db, USERS.free);
    for (const k of Object.keys(ALL_BILLING)) expect(s).not.toHaveProperty(k);
    expect(s.theme).toBe("dark"); // unrelated settings untouched
  });

  it("strips them from update_my_settings too", async () => {
    await as(db, "authenticated", USERS.free, () =>
      db.query("select public.update_my_settings($1::jsonb)", [JSON.stringify({ ...ALL_BILLING, theme: "light" })]),
    );
    const s = await settingsOf(db, USERS.free);
    for (const k of Object.keys(ALL_BILLING)) expect(s).not.toHaveProperty(k);
    expect(s.theme).toBe("light");
  });

  it("strips them when a client inserts a new profile", async () => {
    await as(db, "authenticated", USERS.newUser, () =>
      db.query(
        "insert into public.profiles (id, first_name, last_name, profession, settings) values ($1, 'N', 'U', '', $2)",
        [USERS.newUser, JSON.stringify({ ...ALL_BILLING, theme: "dark" })],
      ),
    );
    const s = await settingsOf(db, USERS.newUser);
    expect(s).toEqual({ theme: "dark" });
  });

  it("cannot write public.subscriptions", async () => {
    await expect(
      as(db, "authenticated", USERS.free, () =>
        db.query("insert into public.subscriptions (user_id, status) values ($1, 'active')", [USERS.free]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, "authenticated", USERS.subscriber, () =>
        db.query("update public.subscriptions set status = 'active' where user_id = $1", [USERS.subscriber]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot read anyone else's subscription", async () => {
    const other = await as(db, "authenticated", USERS.free, () => db.query("select * from public.subscriptions"));
    expect(other.rows).toHaveLength(0);
    const own = await as(db, "authenticated", USERS.subscriber, () => db.query("select status from public.subscriptions"));
    expect(own.rows).toEqual([{ status: "active" }]);
  });
});

describe("ZC 101: client profile updates cannot overwrite Stripe controlled fields", () => {
  let db;
  beforeAll(async () => { db = await freshDb(); });

  it("a stale full settings object keeps the server's billing values", async () => {
    // Old client behaviour: writes back a settings copy loaded before the
    // webhook ran, without the billing keys.
    await as(db, "authenticated", USERS.subscriber, () =>
      db.query("update public.profiles set settings = $1::jsonb where id = $2", [JSON.stringify({ theme: "dark" }), USERS.subscriber]),
    );
    const s = await settingsOf(db, USERS.subscriber);
    expect(s).toMatchObject({ theme: "dark", zeroPlus: true, zeroPlusStatus: "active", stripeCustomerId: "cus_REAL", stripeSubscriptionId: "sub_REAL" });
  });

  it("cannot flip them either (e.g. restoring access or swapping customer)", async () => {
    await as(db, "authenticated", USERS.subscriber, () =>
      db.query("select public.update_my_settings($1::jsonb)", [JSON.stringify({ zeroPlus: false, stripeCustomerId: "cus_SOMEONE_ELSE" })]),
    );
    const s = await settingsOf(db, USERS.subscriber);
    expect(s.zeroPlus).toBe(true);
    expect(s.stripeCustomerId).toBe("cus_REAL");
  });

  it("update_my_settings merges only the patch", async () => {
    await as(db, "authenticated", USERS.free, () =>
      db.query("select public.update_my_settings($1::jsonb)", [JSON.stringify({ weekStart: "mon" })]),
    );
    const s = await settingsOf(db, USERS.free);
    expect(s.weekStart).toBe("mon");
    expect(s.employers).toEqual([{ name: "Tesco", rate: 12.5 }]);
  });

  it("update_my_settings only touches the caller's own row", async () => {
    const before = await settingsOf(db, USERS.subscriber);
    await as(db, "authenticated", USERS.free, () => db.query("select public.update_my_settings('{\"theme\":\"x\"}'::jsonb)"));
    expect(await settingsOf(db, USERS.subscriber)).toEqual(before);
  });

  it("anon cannot call update_my_settings", async () => {
    await expect(
      as(db, "anon", null, () => db.query("select public.update_my_settings('{}'::jsonb)")),
    ).rejects.toThrow(/permission denied/);
  });

  it("the server (service_role) can still write them", async () => {
    await as(db, "service_role", null, () =>
      db.query("update public.profiles set settings = settings || '{\"zeroPlus\":false,\"zeroPlusStatus\":\"canceled\"}'::jsonb where id = $1", [USERS.subscriber]),
    );
    expect(await settingsOf(db, USERS.subscriber)).toMatchObject({ zeroPlus: false, zeroPlusStatus: "canceled" });
  });
});

describe("ZC 101: free question allowance is server side", () => {
  let db;
  beforeAll(async () => { db = await freshDb(); });
  const month = londonMonth();

  it("signed-in users cannot call consume_zero_question or write zero_usage", async () => {
    await expect(
      as(db, "authenticated", USERS.free, () => db.query("select * from public.consume_zero_question($1, $2, 1000)", [USERS.free, month])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, "authenticated", USERS.heavyUser, () => db.query("update public.zero_usage set count = 0 where user_id = $1", [USERS.heavyUser])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, "authenticated", USERS.heavyUser, () => db.query("delete from public.zero_usage where user_id = $1", [USERS.heavyUser])),
    ).rejects.toThrow(/permission denied/);
  });

  it("allows exactly 10 per month, then refuses", async () => {
    const results = [];
    for (let i = 0; i < 12; i++) {
      const { rows } = await as(db, "service_role", null, () =>
        db.query("select * from public.consume_zero_question($1, $2, 10)", [USERS.free, month]),
      );
      results.push(rows[0]);
    }
    expect(results.slice(0, 10).every((r) => r.allowed)).toBe(true);
    expect(results[9].used).toBe(10);
    expect(results[10]).toEqual({ allowed: false, used: 10 });
    expect(results[11]).toEqual({ allowed: false, used: 10 });
  });

  it("counts carried over usage (7 used means 3 left)", async () => {
    const allowed = [];
    for (let i = 0; i < 4; i++) {
      const { rows } = await as(db, "service_role", null, () =>
        db.query("select * from public.consume_zero_question($1, $2, 10)", [USERS.heavyUser, month]),
      );
      allowed.push(rows[0].allowed);
    }
    expect(allowed).toEqual([true, true, true, false]);
  });

  it("users can read their own usage only", async () => {
    const own = await as(db, "authenticated", USERS.heavyUser, () => db.query("select user_id from public.zero_usage"));
    expect(own.rows.every((r) => r.user_id === USERS.heavyUser)).toBe(true);
    expect(own.rows.length).toBeGreaterThan(0);
  });
});
