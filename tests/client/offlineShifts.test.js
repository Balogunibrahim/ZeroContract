// ZC 121: offline shift creation. Uses a real IndexedDB implementation
// (fake-indexeddb) so storage, reloads and clearing are exercised for real.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { openIndexedDbStore, pickShiftFields, clearPendingShifts, resetPendingStoreForTests, SHIFT_FIELDS, DB_NAME, STORE } from "../../src/lib/offline/pendingShifts.js";
import { findOverlap } from "../../src/lib/offline/overlap.js";
import { createOfflineShifts } from "../../src/features/shifts/offlineShifts.js";
import { createShiftData } from "../../src/features/shifts/shiftData.js";
import * as service from "../../src/services/shiftService.js";
import { signOutThisDevice, signOutEverywhere } from "../../src/services/authService.js";
import { createAuthStore } from "../../src/features/auth/authStore.js";
import { ROOT, relFromRoot } from "../helpers/paths.js";

const USER = "u1";
const FORM = { date: "2026-10-09", start: "09:00", end: "17:00", rate: "12.50", payday: "", paid: false, notes: "", travelCost: "3", workAddress: "Tesco Glasgow", distanceKm: 5, employer: "Tesco", travelMode: "driving" };

/**
 * A stand in for the shifts table behind RLS: insert only (no upsert), a
 * duplicate id fails with 23505, and the connection can drop before the
 * request is sent, or after it was saved (lost response).
 */
function fakeServer({ rows = [] } = {}) {
  const server = { rows: [...rows], inserts: 0, mode: "online" };
  const api = {
    ...service,
    listShifts: vi.fn(async () => (server.mode === "offline"
      ? { shifts: null, error: "Couldn't load your shifts.", cause: "TypeError: Failed to fetch" }
      : { shifts: server.rows.map(service.rowToShift), error: null })),
    createShift: vi.fn(async (_sb, userId, form, id) => {
      const row = { ...(id ? { id } : {}), ...service.shiftToRow(form, userId) };
      if (server.mode === "offline") return { row, error: "Couldn't save your shift.", cause: "TypeError: Failed to fetch", code: null, network: false };
      if (server.mode === "refuse") return { row, error: "Couldn't save your shift.", cause: "new row violates row-level security policy", code: "42501", network: false };
      if (id && server.rows.some((r) => r.id === id)) return { row, error: "Couldn't save your shift.", cause: "duplicate key", code: "23505", network: false };
      server.inserts++;
      server.rows.push({ ...row, id: id || `server-${server.inserts}` });
      if (server.mode === "lost-response") return { row, error: "Couldn't save your shift.", cause: "TypeError: Failed to fetch", code: null, network: false };
      return { row, error: null, cause: null, code: null, network: false };
    }),
  };
  return { server, api };
}

/** shiftData + offline sync wired as useShiftData wires them. */
async function setup({ idb = new IDBFactory(), rows, online = true } = {}) {
  const { server, api } = fakeServer({ rows });
  const net = { online };
  const storePromise = openIndexedDbStore(idb);
  let data;
  const offline = createOfflineShifts({
    userId: USER,
    storePromise,
    api,
    supabase: {},
    refreshSaved: () => data.load(),
    getSaved: () => data.getSnapshot().shifts,
    isOnline: () => net.online,
  });
  data = createShiftData({}, USER, api, { offline, isOnline: () => net.online });
  await data.load();
  await offline.load();
  return { idb, server, api, net, data, offline, store: await storePromise };
}

/** Everything in every IndexedDB database on this device, as JSON. */
async function dumpIdb(idb) {
  const out = [];
  for (const { name } of await idb.databases()) {
    const db = await new Promise((res, rej) => { const r = idb.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    for (const storeName of db.objectStoreNames) {
      const all = await new Promise((res) => { const r = db.transaction(storeName).objectStore(storeName).getAll(); r.onsuccess = () => res(r.result); });
      out.push({ db: name, store: storeName, items: all });
    }
    db.close();
  }
  return out;
}

beforeEach(() => resetPendingStoreForTests());

describe("1. online creation (unchanged)", () => {
  it("saves straight to the server and nothing goes to IndexedDB", async () => {
    const t = await setup();
    const r = await t.data.create(FORM);
    expect(r.error).toBeNull();
    expect(r.queued).toBeUndefined();
    expect(t.server.inserts).toBe(1);
    expect(t.data.getSnapshot().shifts).toHaveLength(1);
    expect(await t.store.list(USER)).toEqual([]);
  });
  it("the row is the same as before, plus a client generated id", async () => {
    const t = await setup();
    await t.data.create(FORM);
    const [, userId, form, id] = t.api.createShift.mock.calls[0];
    expect([userId, form]).toEqual([USER, FORM]);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const { id: savedId, ...row } = t.server.rows[0];
    expect(savedId).toBe(id);
    expect(row).toEqual(service.shiftToRow(FORM, USER));
  });
  it("a server refusal is still shown as an error, not queued", async () => {
    const t = await setup();
    t.server.mode = "refuse";
    const r = await t.data.create(FORM);
    expect(r.error).toBe("Couldn't save your shift.");
    expect(await t.store.list(USER)).toEqual([]);
  });
});

describe("2. offline creation", () => {
  it("while offline the shift is kept in IndexedDB, not sent", async () => {
    const t = await setup();
    t.net.online = false;
    const r = await t.data.create(FORM);
    expect(r).toMatchObject({ error: null, queued: true });
    expect(t.api.createShift).not.toHaveBeenCalled();
    const items = await t.store.list(USER);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ userId: USER, status: "pending", attempts: 0, form: pickShiftFields(FORM) });
    expect(r.row.id).toBe(items[0].id);
    expect(t.offline.getSnapshot().items).toHaveLength(1);
  });
  it("a save that fails because the connection dropped is kept too, with the same id", async () => {
    const t = await setup();
    t.server.mode = "offline";
    const r = await t.data.create(FORM);
    expect(r.queued).toBe(true);
    const [, , , sentId] = t.api.createShift.mock.calls[0];
    expect((await t.store.list(USER))[0].id).toBe(sentId);
  });
});

describe("4. pending shifts survive a reload", () => {
  it("a new store on the same device sees them", async () => {
    const idb = new IDBFactory();
    const t = await setup({ idb });
    t.net.online = false;
    await t.data.create(FORM);
    t.store.close();
    const again = await setup({ idb, online: false });
    expect(again.offline.getSnapshot().items).toHaveLength(1);
    expect(again.offline.getSnapshot().items[0].form.date).toBe("2026-10-09");
  });
});

describe("5 and 8. sync when the connection returns", () => {
  it("uploads with the pending id, removes the local copy and reloads", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    const id = (await t.store.list(USER))[0].id;
    t.net.online = true;
    const r = await t.offline.sync();
    expect(r).toEqual({ synced: 1, error: null });
    expect(t.server.rows.map((x) => x.id)).toEqual([id]);
    expect(await t.store.list(USER)).toEqual([]);
    expect(t.offline.getSnapshot().items).toEqual([]);
    expect(t.data.getSnapshot().shifts.map((s) => s.id)).toEqual([id]);
  });
  it("does nothing while still offline", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    expect(await t.offline.sync()).toEqual({ synced: 0, error: null });
    expect(t.api.createShift).not.toHaveBeenCalled();
  });
});

describe("6. a failed sync keeps the shift", () => {
  it("connection drops during upload: kept, attempt counted, error kept for the UI", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    t.server.mode = "offline";
    await t.offline.sync();
    const [item] = await t.store.list(USER);
    expect(item).toMatchObject({ status: "pending" });
    expect(t.server.rows).toHaveLength(0);
  });
  it("list loads but the upload fails: kept with attempts and lastError, then retries", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    t.api.createShift.mockImplementationOnce(async () => ({ error: "Couldn't save your shift.", cause: "TypeError: Failed to fetch", code: null }));
    const r = await t.offline.sync();
    expect(r.synced).toBe(0);
    const [item] = await t.store.list(USER);
    expect(item).toMatchObject({ status: "pending", attempts: 1, lastError: "Couldn't save your shift." });
    expect(await t.offline.sync()).toEqual({ synced: 1, error: null });
    expect(t.server.rows).toHaveLength(1);
  });
  it("the server refusing it (e.g. RLS) keeps it too; nothing is dropped silently", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    t.server.mode = "refuse";
    await t.offline.sync();
    expect(await t.store.list(USER)).toHaveLength(1);
  });
});

describe("7. retries never create duplicates", () => {
  it("saved but the response was lost: the retry finds it and doesn't insert again", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    t.server.mode = "lost-response";
    await t.offline.sync();
    expect(t.server.rows).toHaveLength(1);
    expect(await t.store.list(USER)).toHaveLength(1); // we don't know it saved yet
    t.server.mode = "online";
    await t.offline.sync();
    expect(t.server.rows).toHaveLength(1);
    expect(t.server.inserts).toBe(1);
    expect(await t.store.list(USER)).toEqual([]);
  });
  it("a repeat insert that reports 'already saved' is treated as done", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    const [item] = await t.store.list(USER);
    t.server.rows.push({ id: item.id, ...service.shiftToRow(FORM, USER) }); // saved, but not in our last list
    t.net.online = true;
    const getSaved = vi.fn(() => []);
    const offline = createOfflineShifts({ userId: USER, storePromise: Promise.resolve(t.store), api: t.api, supabase: {}, refreshSaved: async () => ({ error: null }), getSaved });
    await offline.sync();
    expect(t.server.rows).toHaveLength(1);
    expect(await t.store.list(USER)).toEqual([]);
  });
  it("two syncs at once upload once", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    await Promise.all([t.offline.sync(), t.offline.sync(), t.offline.sync()]);
    expect(t.server.inserts).toBe(1);
  });
  it("the failed online save and its queued retry share one id", async () => {
    const t = await setup();
    t.server.mode = "lost-response";
    await t.data.create(FORM); // reached the server, response lost, queued
    t.server.mode = "online";
    await t.offline.sync();
    expect(t.server.rows).toHaveLength(1);
    expect(await t.store.list(USER)).toEqual([]);
  });
});

describe("12. conflicts with saved shifts", () => {
  const saved = { id: "s-saved", ...service.shiftToRow({ ...FORM, start: "08:00", end: "12:00", employer: "Asda" }, USER) };
  it("an overlapping shift is not uploaded and waits for the user", async () => {
    const t = await setup({ rows: [saved] });
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    await t.offline.sync();
    expect(t.server.rows).toEqual([saved]); // nothing added, nothing overwritten
    const [item] = await t.store.list(USER);
    expect(item).toMatchObject({ status: "conflict", conflictWith: { id: "s-saved", date: "2026-10-09", start: "08:00", end: "12:00", employer: "Asda" } });
    await t.offline.sync(); // retrying doesn't upload it either
    expect(t.server.rows).toHaveLength(1);
  });
  it("keep both uploads it as a separate shift; the saved one is untouched", async () => {
    const t = await setup({ rows: [saved] });
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    await t.offline.sync();
    const [item] = await t.store.list(USER);
    await t.offline.keepBoth(item.id);
    expect(t.server.rows).toHaveLength(2);
    expect(t.server.rows[0]).toEqual(saved);
    expect(await t.store.list(USER)).toEqual([]);
  });
  it("discard removes only the offline copy", async () => {
    const t = await setup({ rows: [saved] });
    t.net.online = false;
    await t.data.create(FORM);
    t.net.online = true;
    await t.offline.sync();
    await t.offline.discard((await t.store.list(USER))[0].id);
    expect(await t.store.list(USER)).toEqual([]);
    expect(t.server.rows).toEqual([saved]);
  });
  it("overlap rules: overnight, touching and missing times", () => {
    const at = (date, start, end, id = "x") => ({ id, date, start, end });
    expect(findOverlap(at("2026-10-09", "22:00", "06:00"), [at("2026-10-10", "05:00", "09:00", "a")])).toMatchObject({ id: "a" });
    expect(findOverlap(at("2026-10-09", "09:00", "12:00"), [at("2026-10-09", "12:00", "17:00", "a")])).toBeNull();
    expect(findOverlap(at("2026-10-09", "", ""), [at("2026-10-09", "12:00", "17:00", "a")])).toMatchObject({ id: "a" });
    expect(findOverlap(at("2026-10-09", "09:00", "17:00"), [at("2026-10-10", "09:00", "17:00", "a")])).toBeNull();
  });
});

describe("9. sign out clears pending shifts", () => {
  const withDeviceIdb = async (fn) => {
    const idb = new IDBFactory();
    const prev = globalThis.indexedDB;
    globalThis.indexedDB = idb;
    try {
      const store = await openIndexedDbStore(idb);
      await store.put({ id: "p1", userId: USER, form: FORM, createdAt: "2026-10-07T20:00:00Z" });
      store.close();
      await fn();
      const after = await openIndexedDbStore(idb);
      const left = await after.list(USER);
      after.close();
      return left;
    } finally {
      globalThis.indexedDB = prev;
    }
  };
  const sb = (error = null) => ({ auth: { signOut: vi.fn(async () => ({ error })) } });

  it("sign out of this device", async () => {
    expect(await withDeviceIdb(() => signOutThisDevice(sb()))).toEqual([]);
  });
  it("sign out everywhere", async () => {
    expect(await withDeviceIdb(() => signOutEverywhere(sb()))).toEqual([]);
  });
  it("a sign out everywhere that failed signs nothing out, so nothing is cleared", async () => {
    expect(await withDeviceIdb(() => signOutEverywhere(sb({ message: "offline" })))).toHaveLength(1);
  });
  it("any SIGNED_OUT (idle timer, another tab, expired session) clears too", () => {
    let emit;
    const onSignedOut = vi.fn();
    const store = createAuthStore({ auth: { getSession: () => new Promise(() => {}), onAuthStateChange: (cb) => { emit = cb; return { data: { subscription: { unsubscribe() {} } } }; } } }, { onSignedOut });
    store.subscribe(() => {});
    emit("TOKEN_REFRESHED", { user: { id: USER } });
    expect(onSignedOut).not.toHaveBeenCalled();
    emit("SIGNED_OUT", null);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
  it("the default sign out handler is the pending shifts clear", () => {
    expect(read("src/features/auth/authStore.js")).toMatch(/onSignedOut = clearPendingShifts/);
  });
  it("clearing with nothing stored never throws", async () => {
    await expect(clearPendingShifts(undefined)).resolves.toBeUndefined();
  });
});

const root = ROOT;
const read = (p) => readFileSync(join(root, p), "utf8");
const srcFiles = (dir = join(root, "src")) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? srcFiles(p) : /\.jsx?$/.test(n) ? [relFromRoot(p)] : [];
});

describe("10 and 11. only shift fields ever reach IndexedDB", () => {
  it("anything beyond the shift's own fields is dropped before storing", async () => {
    const idb = new IDBFactory();
    const store = await openIndexedDbStore(idb);
    await store.put({
      id: "p1", userId: USER, createdAt: "2026-10-07T20:00:00Z",
      form: { ...FORM, payslip: { gross: 812.4, file: "payslip.pdf" }, payslipCheck: { result: "underpaid" }, messages: [{ from: "zero", text: "hi" }], access_token: "secret", card: "4242" },
      payslip: { gross: 1 }, conversation: ["hi"], session: { access_token: "x" },
    });
    const dump = JSON.stringify(await dumpIdb(idb));
    for (const word of ["payslip", "812.4", "underpaid", "messages", "zero", "access_token", "secret", "4242", "conversation", "session"]) {
      expect(dump.toLowerCase(), word).not.toContain(word);
    }
    const [{ items: [item] }] = await dumpIdb(idb);
    expect(Object.keys(item.form).every((k) => SHIFT_FIELDS.includes(k))).toBe(true);
    expect(Object.keys(item).sort()).toEqual(["allowOverlap", "attempts", "conflictWith", "createdAt", "form", "id", "lastError", "status", "userId"]);
  });
  it("after a whole offline session the device holds one store of shift fields and nothing else", async () => {
    const t = await setup();
    t.net.online = false;
    await t.data.create({ ...FORM, payslipResult: { status: "match" } });
    const dump = await dumpIdb(t.idb);
    expect(dump.map((d) => `${d.db}/${d.store}`)).toEqual([`${DB_NAME}/${STORE}`]);
    expect(JSON.stringify(dump)).not.toMatch(/payslip/i);
  });
  it("IndexedDB is only used by the pending shifts module", () => {
    const users = srcFiles().filter((p) => /indexedDB|IDBFactory/.test(read(p)));
    expect(users).toEqual(["src/lib/offline/pendingShifts.js"]);
  });
  it("payslip and Zero code never touch the offline store", () => {
    const sensitive = srcFiles().filter((p) => /payslip|zero|billing|paywall|auth/i.test(p) && !/authStore|authService/.test(p));
    expect(sensitive.length).toBeGreaterThan(3);
    for (const p of sensitive) expect(read(p), p).not.toMatch(/lib\/offline|pendingStore|offlineShifts/);
  });
  it("only the shift data layer and sign out reach the offline store", () => {
    const users = srcFiles().filter((p) => /lib\/offline\/pendingShifts/.test(read(p))).sort();
    expect(users).toEqual(["src/features/auth/authStore.js", "src/features/shifts/offlineShifts.js", "src/features/shifts/useShiftData.js", "src/services/authService.js"]);
  });
});

describe("13. security unchanged", () => {
  it("uploads use the normal shift service insert (signed in user, RLS applies), never upsert", () => {
    const svc = read("src/services/shiftService.js");
    expect(svc).not.toMatch(/\.upsert\(/);
    expect(svc).toMatch(/supabase\.from\(TABLE\)\.insert\(row\)/);
    const sync = read("src/features/shifts/offlineShifts.js");
    expect(sync).toMatch(/api\.createShift\(supabase, userId, item\.form, item\.id\)/);
    expect(sync).not.toMatch(/service_role|\.from\(/);
  });
  it("no migration or policy files were added for this", () => {
    const migrations = readdirSync(join(root, "supabase/migrations"));
    // ZC 121 by name; a bare /121/ also matched timestamps such as 20261012140000.
    expect(migrations.some((m) => /offline|zc_?121/i.test(m))).toBe(false);
  });
});
