// ZC 014: a reactive interface for shift data, with loading, error and
// refresh states, that hides Supabase from components.
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createShiftData } from "../../src/features/shifts/shiftData.js";

const SHIFT = (id) => ({ id, date: "2026-10-01", start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false });

/** A fake shift service. listResults are returned in order; the last one repeats. */
function fakeApi({ listResults = [{ shifts: [], error: null }], writeError = null } = {}) {
  let i = 0;
  const calls = [];
  const write = (name) => vi.fn(async (...args) => { calls.push([name, ...args.slice(1)]); return { error: writeError, row: { id: "new" } }; });
  return {
    calls,
    listShifts: vi.fn(async () => listResults[Math.min(i++, listResults.length - 1)]),
    createShift: write("create"),
    updateShift: write("update"),
    deleteShift: write("delete"),
    markShiftsPaid: write("markPaid"),
    setShiftPaid: write("setPaid"),
  };
}

describe("loading", () => {
  it("starts empty and not loading, then loads the shifts", async () => {
    const api = fakeApi({ listResults: [{ shifts: [SHIFT(1), SHIFT(2)], error: null }] });
    const data = createShiftData({}, "u1", api);
    expect(data.getSnapshot()).toEqual({ shifts: [], loading: false, loaded: false, error: null, initialCount: null });
    const p = data.load();
    expect(data.getSnapshot().loading).toBe(true);
    await p;
    expect(data.getSnapshot()).toEqual({ shifts: [SHIFT(1), SHIFT(2)], loading: false, loaded: true, error: null, initialCount: 2 });
  });

  it("a failed first load has an error and nothing loaded", async () => {
    const data = createShiftData({}, "u1", fakeApi({ listResults: [{ shifts: null, error: "Couldn't load your shifts." }] }));
    const r = await data.load();
    expect(r.error).toBe("Couldn't load your shifts.");
    expect(data.getSnapshot()).toMatchObject({ loaded: false, loading: false, error: "Couldn't load your shifts.", shifts: [] });
  });

  it("refresh after a failure recovers and clears the error", async () => {
    const data = createShiftData({}, "u1", fakeApi({ listResults: [{ shifts: null, error: "x" }, { shifts: [SHIFT(1)], error: null }] }));
    await data.load();
    await data.refresh();
    expect(data.getSnapshot()).toMatchObject({ loaded: true, error: null, shifts: [SHIFT(1)], initialCount: 1 });
  });

  it("a failed refresh keeps the shifts already on screen", async () => {
    const data = createShiftData({}, "u1", fakeApi({ listResults: [{ shifts: [SHIFT(1)], error: null }, { shifts: null, error: "offline" }] }));
    await data.load();
    await data.refresh();
    expect(data.getSnapshot()).toMatchObject({ loaded: true, error: "offline", shifts: [SHIFT(1)] });
  });

  it("initialCount is the count at the first successful load and doesn't change", async () => {
    const data = createShiftData({}, "u1", fakeApi({ listResults: [{ shifts: [], error: null }, { shifts: [SHIFT(1)], error: null }] }));
    await data.load();
    await data.refresh();
    expect(data.getSnapshot()).toMatchObject({ initialCount: 0, shifts: [SHIFT(1)] });
  });

  it("an older load finishing late doesn't overwrite a newer one", async () => {
    let resolveFirst;
    const api = fakeApi();
    api.listShifts = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockImplementationOnce(async () => ({ shifts: [SHIFT(2)], error: null }));
    const data = createShiftData({}, "u1", api);
    const first = data.load();
    await data.load();
    resolveFirst({ shifts: [SHIFT(1)], error: null });
    await first;
    expect(data.getSnapshot().shifts).toEqual([SHIFT(2)]);
  });

  it("subscribers hear every change and can unsubscribe", async () => {
    const data = createShiftData({}, "u1", fakeApi({ listResults: [{ shifts: [SHIFT(1)], error: null }] }));
    const l = vi.fn();
    const off = data.subscribe(l);
    await data.load();
    expect(l).toHaveBeenCalledTimes(2); // loading, loaded
    off();
    await data.load();
    expect(l).toHaveBeenCalledTimes(2);
  });
});

describe("changes", () => {
  it("each action calls the service for this user and reloads after success", async () => {
    const api = fakeApi({ listResults: [{ shifts: [SHIFT(1)], error: null }] });
    const data = createShiftData({}, "u1", api);
    const form = { date: "2026-10-02" };
    for (const r of [await data.create(form), await data.update("s1", form), await data.remove("s1"), await data.markPaid(["a", "b"]), await data.setPaid("s1", true)]) {
      expect(r.error).toBeNull();
      expect(r.refreshError).toBeNull();
    }
    expect(api.calls).toEqual([
      ["create", "u1", form, expect.stringMatching(/^[0-9a-f-]{36}$/)], // ZC 121: client uuid, so retries can't duplicate
      ["update", "u1", "s1", form],
      ["delete", "s1"],
      ["markPaid", ["a", "b"]],
      ["setPaid", "s1", true],
    ]);
    expect(api.listShifts).toHaveBeenCalledTimes(5);
    expect(data.getSnapshot().shifts).toEqual([SHIFT(1)]);
  });

  it("a failed change returns its error and doesn't reload", async () => {
    const api = fakeApi({ writeError: "Couldn't delete that shift." });
    const data = createShiftData({}, "u1", api);
    const r = await data.remove("s1");
    expect(r.error).toBe("Couldn't delete that shift.");
    expect(api.listShifts).not.toHaveBeenCalled();
  });

  it("a change that worked but couldn't reload says so separately", async () => {
    const api = fakeApi({ listResults: [{ shifts: null, error: "offline" }] });
    const data = createShiftData({}, "u1", api);
    const r = await data.setPaid("s1", true);
    expect(r).toMatchObject({ error: null, refreshError: "offline" });
  });

  it("marking no shifts paid does nothing", async () => {
    const api = fakeApi();
    const r = await createShiftData({}, "u1", api).markPaid([]);
    expect(r).toEqual({ error: null });
    expect(api.calls).toHaveLength(0);
  });
});

describe("components don't know about Supabase", () => {
  it("App gets shifts from useShiftData, not the shift service", () => {
    const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/const shiftData = useShiftData\(session\.user\.id\);/);
    expect(app).not.toMatch(/services\/shiftService/);
  });

  it("only the shift data layer imports the shift service", () => {
    const root = new URL("../../", import.meta.url).pathname;
    const files = (dir) => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.jsx?$/.test(n) ? [p] : [];
    });
    const hits = files(join(root, "src")).filter((p) => /services\/shiftService/.test(readFileSync(p, "utf8"))).map((p) => relative(root, p));
    // ZC 121: the offline sync (wired in useShiftData) and the pending shift
    // display helper (row mapping only) also use it; still no component does.
    expect(hits.sort()).toEqual(["src/features/shifts/pendingAsShift.js", "src/features/shifts/shiftData.js", "src/features/shifts/useShiftData.js"]);
  });
});
