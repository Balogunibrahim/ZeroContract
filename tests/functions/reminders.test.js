// Audit blocker B1: send-reminders runs only for the scheduled job, rejects
// everything else before any work, and never returns user or subscription
// ids. Reminder behaviour is the same as the version that was deployed.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  handleSendReminders, authorise, timingSafeEqual, deliverToSubscriptions,
  SECRET_HEADER, MIN_SECRET_LENGTH,
} from "../../supabase/functions/_shared/reminders.ts";

const SECRET = "s3cr3t-0123456789-abcdefghij-KLMNOP"; // 35 characters
const USER_A = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SUB_A = "sub-aaaa-0001";
const SUB_B = "sub-bbbb-0002";

/** London wall clock time on a given date (BST in October: UTC+1). */
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+01:00`);

function fakeWorld({ shifts = [], subs = { [USER_A]: [SUB_A], [USER_B]: [SUB_B] }, profiles = {} } = {}) {
  const calls = [];
  const sent = [];
  const marked = [];
  const pick = (pred) => shifts.filter(pred).map((s) => ({ ...s }));
  const store = {
    paydayShifts: async (d) => { calls.push("payday"); return pick((s) => s.payday === d && !s.payday_reminder_sent); },
    dayBeforeShifts: async (d) => { calls.push("dayBefore"); return pick((s) => s.date === d && !s.day_before_reminder_sent); },
    hourBeforeShifts: async (d) => { calls.push("hourBefore"); return pick((s) => s.date === d && !s.hour_before_reminder_sent); },
    markSent: async (id, flag) => { calls.push("mark"); marked.push([id, flag]); const s = shifts.find((x) => x.id === id); if (s) s[flag] = true; },
    subscribedUserIds: async () => { calls.push("subs"); return Object.keys(subs); },
    overdueUnpaidShifts: async (today) => { calls.push("overdue"); return pick((s) => !s.paid && s.date < today && s.payday && s.payday < today); },
    lastOwedReminder: async (uid) => { calls.push("lastOwed"); return profiles[uid] ?? null; },
    setLastOwedReminder: async (uid, d) => { calls.push("setOwed"); profiles[uid] = d; },
  };
  const pushed = [];
  const removed = [];
  const sendToUser = vi.fn(async (uid, title, body) => {
    sent.push({ uid, title, body });
    await deliverToSubscriptions(
      (subs[uid] || []).map((id) => ({ id, subscription: { endpoint: `https://push.example/${id}` } })),
      JSON.stringify({ title, body, url: "/" }),
      async (subscription) => { if (subscription.endpoint.endsWith("gone")) { const e = new Error("Gone"); e.statusCode = 410; throw e; } pushed.push(subscription.endpoint); },
      async (id) => { removed.push(id); },
    );
  });
  return { store, sendToUser, calls, sent, marked, pushed, removed, profiles };
}

const req = ({ secret, method = "POST", header = SECRET_HEADER, extra = {} } = {}) =>
  new Request("https://example.test/functions/v1/send-reminders", {
    method,
    headers: { "Content-Type": "application/json", ...(secret !== undefined ? { [header]: secret } : {}), ...extra },
    body: method === "POST" ? "{}" : undefined,
  });

async function call(world, request, opts = {}) {
  const secret = "secret" in opts ? opts.secret : SECRET; // undefined means "not set on the server"
  const now = opts.now ?? at("2026-10-08", "09:00");
  const logs = [];
  const res = await handleSendReminders(request, { secret, store: world.store, sendToUser: world.sendToUser, now: () => now, log: (m) => logs.push(m) });
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text), logs };
}

const SHIFTS = () => [
  { id: "shift-payday", user_id: USER_A, date: "2026-10-01", start_time: "09:00:00", payday: "2026-10-09", paid: false, hours: 8, rate: 12.5 },
  { id: "shift-overdue-1", user_id: USER_B, date: "2026-09-20", start_time: "09:00:00", payday: "2026-10-01", paid: false, hours: 8, rate: 12.5 },
  { id: "shift-overdue-2", user_id: USER_B, date: "2026-09-21", start_time: "09:00:00", payday: "2026-10-01", paid: false, hours: 4, rate: 12.5 },
  { id: "shift-tomorrow", user_id: USER_A, date: "2026-10-09", start_time: "07:30:00", payday: null, paid: false, hours: 8, rate: 12.5 },
  { id: "shift-soon", user_id: USER_A, date: "2026-10-08", start_time: "10:00:00", payday: null, paid: false, hours: 6, rate: 12.5 },
];

describe("authorised invocation (the scheduled job)", () => {
  it("runs the reminders and returns counts only", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    const r = await call(w, req({ secret: SECRET }));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, sent: 3, owedSent: 1 }); // payday + starting soon + owed
    expect(w.sent.map((s) => s.title).sort()).toEqual(["Payday tomorrow", "Shift starting soon", "You're owed money"]);
  });
  it("is not cached", async () => {
    const w = fakeWorld();
    const res = await handleSendReminders(req({ secret: SECRET }), { secret: SECRET, store: w.store, sendToUser: w.sendToUser, now: () => at("2026-10-08", "12:00") });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("rejected before any reminder processing", () => {
  const cases = {
    "missing secret": req({}),
    "incorrect secret": req({ secret: "wrong-secret-0123456789-abcdefghij" }),
    "correct secret with one character changed": req({ secret: SECRET.slice(0, -1) + "Q" }),
    "secret as a prefix": req({ secret: SECRET.slice(0, 20) }),
    "empty secret header": req({ secret: "" }),
    "secret sent as a Bearer token instead of the header": req({ extra: { Authorization: `Bearer ${SECRET}` } }),
    "secret in the wrong header": req({ secret: SECRET, header: "x-secret" }),
  };
  for (const [name, request] of Object.entries(cases)) {
    it(`${name}: 401, nothing read or sent`, async () => {
      const w = fakeWorld({ shifts: SHIFTS() });
      const r = await call(w, request);
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ ok: false, error: "unauthorised" });
      expect(w.calls).toEqual([]);
      expect(w.sendToUser).not.toHaveBeenCalled();
    });
  }

  it("unauthorised invocation by anyone else (e.g. a browser GET): refused, nothing touched", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    const r = await call(w, req({ method: "GET", secret: SECRET }));
    expect(r.status).toBe(405);
    expect(w.calls).toEqual([]);
  });

  it("refuses to run at all when the server secret is missing or weak", async () => {
    for (const weak of [undefined, "", "short-secret"]) {
      const w = fakeWorld({ shifts: SHIFTS() });
      const r = await call(w, req({ secret: weak || "anything" }), { secret: weak });
      expect(r.status).toBe(500);
      expect(r.body).toEqual({ ok: false, error: "not_configured" });
      expect(w.calls).toEqual([]);
    }
    expect(MIN_SECRET_LENGTH).toBeGreaterThanOrEqual(32);
  });

  it("the comparison is constant time over the full length", () => {
    expect(timingSafeEqual(SECRET, SECRET)).toBe(true);
    expect(timingSafeEqual(SECRET, SECRET + "x")).toBe(false);
    expect(timingSafeEqual("", SECRET)).toBe(false);
    expect(authorise(req({ secret: SECRET }), SECRET)).toBe("ok");
  });
});

describe("nothing internal in responses", () => {
  const ids = [USER_A, USER_B, SUB_A, SUB_B, "shift-payday", "shift-overdue-1", "shift-soon", "push.example"];
  it("an authorised run's response has no user ids or push subscription ids", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    const r = await call(w, req({ secret: SECRET }));
    expect(w.pushed.length).toBeGreaterThan(0); // pushes did go to those subscriptions
    for (const id of ids) expect(r.text, id).not.toContain(id);
    expect(Object.keys(r.body).sort()).toEqual(["ok", "owedSent", "sent"]);
  });
  it("internal logs don't carry ids either", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    const r = await call(w, req({ secret: SECRET }));
    for (const id of ids) expect(r.logs.join("\n"), id).not.toContain(id);
  });
  it("a database failure returns a generic error, no detail", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    w.store.paydayShifts = async () => { throw new Error(`relation "shifts" failed for ${USER_A} subscription ${SUB_A}`); };
    const r = await call(w, req({ secret: SECRET }));
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ ok: false, error: "reminders_failed" });
    for (const s of [USER_A, SUB_A, "relation", "shifts"]) expect(r.text).not.toContain(s);
    for (const s of [USER_A, SUB_A]) expect(r.logs.join("\n")).not.toContain(s);
  });
  it("the 401 response says nothing about the secret or the database", async () => {
    const r = await call(fakeWorld(), req({ secret: "nope" }));
    expect(r.text).not.toMatch(/REMINDERS_CRON_SECRET|x-cron-secret|shifts|subscription/i);
  });
});

describe("reminder behaviour is unchanged", () => {
  it("08:30 to 09:30: payday tomorrow, flagged so it never repeats", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    await call(w, req({ secret: SECRET }), { now: at("2026-10-08", "08:45") });
    expect(w.sent).toContainEqual({ uid: USER_A, title: "Payday tomorrow", body: "Your pay is due tomorrow." });
    expect(w.marked).toContainEqual(["shift-payday", "payday_reminder_sent"]);
    const again = fakeWorld({ shifts: SHIFTS().map((s) => ({ ...s, payday_reminder_sent: true })) });
    await call(again, req({ secret: SECRET }), { now: at("2026-10-08", "09:00") });
    expect(again.sent.find((s) => s.title === "Payday tomorrow")).toBeUndefined();
  });
  it("outside the morning window: no payday or owed reminders", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    await call(w, req({ secret: SECRET }), { now: at("2026-10-08", "12:00") });
    expect(w.sent.map((s) => s.title)).toEqual([]);
  });
  it("18:30 to 19:30: shift tomorrow, with its start time", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    await call(w, req({ secret: SECRET }), { now: at("2026-10-08", "19:00") });
    expect(w.sent).toContainEqual({ uid: USER_A, title: "Shift tomorrow", body: "You have a shift starting at 07:30." });
    expect(w.marked).toContainEqual(["shift-tomorrow", "day_before_reminder_sent"]);
  });
  it("45 to 75 minutes before a shift today: starting soon", async () => {
    for (const [time, expected] of [["08:44", false], ["08:45", true], ["09:15", true], ["09:16", false]]) {
      const w = fakeWorld({ shifts: SHIFTS() });
      await call(w, req({ secret: SECRET }), { now: at("2026-10-08", time) });
      expect(w.sent.some((s) => s.title === "Shift starting soon" && s.body === "Your shift starts at 10:00."), time).toBe(expected);
    }
  });
  it("owed money: sums overdue unpaid shifts, once every 7 days, subscribed users only", async () => {
    const w = fakeWorld({ shifts: SHIFTS() });
    await call(w, req({ secret: SECRET }), { now: at("2026-10-08", "09:00") });
    expect(w.sent).toContainEqual({ uid: USER_B, title: "You're owed money", body: "£150.00 across 2 shifts is past its payday but not marked paid. Chase it up, then tick it off." });
    expect(w.profiles[USER_B]).toBe("2026-10-08");
    const recent = fakeWorld({ shifts: SHIFTS(), profiles: { [USER_B]: "2026-10-03" } });
    await call(recent, req({ secret: SECRET }), { now: at("2026-10-08", "09:00") });
    expect(recent.sent.find((s) => s.title === "You're owed money")).toBeUndefined();
    const unsubscribed = fakeWorld({ shifts: SHIFTS(), subs: { [USER_A]: [SUB_A] } });
    await call(unsubscribed, req({ secret: SECRET }), { now: at("2026-10-08", "09:00") });
    expect(unsubscribed.sent.find((s) => s.title === "You're owed money")).toBeUndefined();
  });
  it("expired push subscriptions (410) are removed; others still delivered", async () => {
    const w = fakeWorld({ shifts: SHIFTS(), subs: { [USER_A]: [SUB_A, "sub-gone"], [USER_B]: [SUB_B] } });
    await call(w, req({ secret: SECRET }), { now: at("2026-10-08", "09:00") });
    expect(w.removed).toEqual(["sub-gone", "sub-gone"]); // two reminders for user A this run
    expect(w.pushed).toContain(`https://push.example/${SUB_A}`);
  });
});

describe("wiring", () => {
  const index = readFileSync(new URL("../../supabase/functions/send-reminders/index.ts", import.meta.url), "utf8");
  it("the function reads the secret from REMINDERS_CRON_SECRET and goes through the handler", () => {
    expect(index).toMatch(/Deno\.serve\(\(req\) => handleSendReminders\(req, \{ secret: Deno\.env\.get\("REMINDERS_CRON_SECRET"\)/);
  });
  it("uses the pinned shared service client, no unpinned imports", () => {
    expect(index).toMatch(/import \{ admin \} from "\.\.\/_shared\/supabase\.ts";/);
    expect(index).not.toMatch(/jsr:@supabase\/supabase-js@2"/);
    expect(index).toMatch(/npm:web-push@3\.6\.7/);
  });
  it("logs no ids", () => {
    expect(index).not.toMatch(/log\([^)]*(userId|user_id|sub\.id|\$\{id\})/);
  });
});
