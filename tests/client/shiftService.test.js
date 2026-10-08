// ZC 011: shift reads and writes go through one testable service.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { rowToShift, shiftToRow, listShifts, createShift, updateShift, deleteShift, markShiftsPaid, setShiftPaid } from "../../src/services/shiftService.js";

/** A Supabase stand in that records each query and returns `result` (or throws). */
function fakeSupabase(result = { data: null, error: null }) {
  const calls = [];
  const from = (table) => {
    const q = { table, ops: [] };
    calls.push(q);
    const chain = new Proxy({}, {
      get(_, op) {
        if (op === "then") {
          if (result instanceof Error) return (_res, rej) => Promise.reject(result).then(_res, rej);
          return (res, rej) => Promise.resolve(result).then(res, rej);
        }
        return (...args) => { q.ops.push([op, ...args]); return chain; };
      },
    });
    return chain;
  };
  return { from, calls };
}

const ROW = { id: "s1", user_id: "u1", date: "2026-10-01", start_time: "09:00:00", end_time: "17:30:00", hours: "8.5", rate: "12.50", payday: "2026-10-31", paid: false, notes: null, travel_cost: "5.60", work_address: "Tesco Glasgow", distance_km: "10.0", employer: "Tesco", travel_mode: "driving" };
const FORM = { date: "2026-10-01", start: "22:00", end: "06:00", rate: "12.50", payday: "", paid: false, notes: "Night", travelCost: "", workAddress: "  Care Home  ", distanceKm: null, employer: " Care ", travelMode: "transit" };

describe("mapping", () => {
  it("turns a database row into the app's shift object", () => {
    expect(rowToShift(ROW)).toEqual({
      id: "s1", date: "2026-10-01", start: "09:00", end: "17:30", hours: 8.5, rate: 12.5, payday: "2026-10-31", paid: false,
      notes: "", travelCost: 5.6, workAddress: "Tesco Glasgow", distanceKm: 10, employer: "Tesco", travelMode: "driving",
      actualStart: null, actualEnd: null, breakMinutes: null, // ZC 175: not recorded
    });
  });

  it("turns the form into a row, with hours from the finance engine (overnight included)", () => {
    expect(shiftToRow(FORM, "u1")).toEqual({
      user_id: "u1", date: "2026-10-01", start_time: "22:00", end_time: "06:00", hours: 8, rate: 12.5, payday: null, paid: false,
      notes: "Night", travel_cost: 0, work_address: "Care Home", distance_km: null, employer: "Care", travel_mode: "transit",
    });
  });

  it("empty optional fields become null, as before", () => {
    const row = shiftToRow({ ...FORM, workAddress: "", employer: "", travelMode: "" }, "u1");
    expect(row).toMatchObject({ work_address: null, employer: null, travel_mode: null });
  });
});

describe("reads", () => {
  it("lists the user's shifts oldest first and maps them", async () => {
    const sb = fakeSupabase({ data: [ROW], error: null });
    const r = await listShifts(sb);
    expect(r.error).toBeNull();
    expect(r.shifts[0].start).toBe("09:00");
    expect(r.rows).toEqual([ROW]);
    expect(sb.calls[0]).toEqual({ table: "shifts", ops: [["select", "*"], ["order", "date", { ascending: true }]] });
  });

  it("an empty account gives an empty list, not an error", async () => {
    const r = await listShifts(fakeSupabase({ data: [], error: null }));
    expect(r).toMatchObject({ shifts: [], rows: [], error: null });
  });

  it("surfaces a database error as a clear message, keeping the detail", async () => {
    const r = await listShifts(fakeSupabase({ data: null, error: { message: "permission denied" } }));
    expect(r).toMatchObject({ shifts: null, error: "Couldn't load your shifts. Check your connection and try again.", cause: "permission denied" });
  });

  it("surfaces a network failure instead of throwing", async () => {
    const r = await listShifts(fakeSupabase(new Error("Failed to fetch")));
    expect(r).toMatchObject({ error: "Couldn't load your shifts. Check your connection and try again.", cause: "Failed to fetch" });
  });
});

describe("writes", () => {
  it("creates a shift with the mapped row", async () => {
    const sb = fakeSupabase();
    const r = await createShift(sb, "u1", FORM);
    expect(r.error).toBeNull();
    expect(sb.calls[0].ops).toEqual([["insert", shiftToRow(FORM, "u1")]]);
  });

  it("updates only the given shift", async () => {
    const sb = fakeSupabase();
    await updateShift(sb, "u1", "s1", FORM);
    expect(sb.calls[0].ops).toEqual([["update", shiftToRow(FORM, "u1")], ["eq", "id", "s1"]]);
  });

  it("deletes only the given shift", async () => {
    const sb = fakeSupabase();
    await deleteShift(sb, "s1");
    expect(sb.calls[0].ops).toEqual([["delete"], ["eq", "id", "s1"]]);
  });

  it("marks several shifts paid in one update, and does nothing for none", async () => {
    const sb = fakeSupabase();
    await markShiftsPaid(sb, ["a", "b"]);
    expect(sb.calls[0].ops).toEqual([["update", { paid: true }], ["in", "id", ["a", "b"]]]);
    const none = fakeSupabase();
    expect(await markShiftsPaid(none, [])).toEqual({ error: null, cause: null });
    expect(none.calls).toHaveLength(0);
  });

  it("sets one shift paid or unpaid", async () => {
    const sb = fakeSupabase();
    await setShiftPaid(sb, "s1", false);
    expect(sb.calls[0].ops).toEqual([["update", { paid: false }], ["eq", "id", "s1"]]);
  });

  it("every write surfaces database and network errors as a plain message for the user", async () => {
    const dbErr = fakeSupabase({ data: null, error: { message: "new row violates row-level security policy" } });
    const netErr = fakeSupabase(new Error("Failed to fetch"));
    for (const sb of [dbErr, netErr]) {
      const results = [await createShift(sb, "u1", FORM), await updateShift(sb, "u1", "s1", FORM), await deleteShift(sb, "s1"), await markShiftsPaid(sb, ["a"]), await setShiftPaid(sb, "s1", true)];
      for (const r of results) {
        expect(r.error).toMatch(/^Couldn't .+ Check your connection and try again\.$/);
        expect(r.cause).toMatch(/row-level security|Failed to fetch/);
      }
    }
  });

  it("each action has its own message", async () => {
    const sb = fakeSupabase({ data: null, error: {} });
    expect((await createShift(sb, "u1", FORM)).error).toBe("Couldn't save your shift. Check your connection and try again.");
    expect((await deleteShift(sb, "s1")).error).toBe("Couldn't delete that shift. Check your connection and try again.");
    expect((await markShiftsPaid(sb, ["a"])).error).toBe("Couldn't mark those shifts as paid. Check your connection and try again.");
    expect((await setShiftPaid(sb, "s1", true)).error).toBe("Couldn't update that shift. Check your connection and try again.");
  });

  it("success has no error and no cause", async () => {
    expect(await deleteShift(fakeSupabase(), "s1")).toEqual({ error: null, cause: null });
  });
});

describe("no raw shift queries outside the service", () => {
  const files = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(jsx?)$/.test(n) ? [p] : [];
  });
  it("only src/services/shiftService.js uses the shifts table", () => {
    const root = new URL("../../", import.meta.url).pathname;
    const src = files(join(root, "src"));
    const hits = src.filter((p) => /from\(\s*["'`]shifts["'`]\s*\)/.test(readFileSync(p, "utf8"))).map((p) => relative(root, p));
    expect(hits).toEqual([]); // no component queries the table directly
    expect(readFileSync(join(root, "src/services/shiftService.js"), "utf8")).toMatch(/const TABLE = "shifts";/);
  });
});
