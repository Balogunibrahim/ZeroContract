// ZC 050: fast shift entry defaults.
import { describe, it, expect } from "vitest";
import {
  recentEmployers, defaultsForEmployer, initialNewShift, applyEmployer, formFromShift, quickDates, lastShiftFor, blankForm,
} from "../../src/lib/shiftDefaults.js";

const S = (o) => ({ start: "09:00", end: "17:00", rate: 12, travelCost: 0, workAddress: "", travelMode: null, distanceKm: null, ...o });
const shifts = [
  S({ date: "2026-09-01", employer: "Asda", rate: 11.5, start: "06:00", end: "14:00", workAddress: "Asda Greenock", travelCost: 4.2, travelMode: "transit" }),
  S({ date: "2026-10-01", employer: "Tesco", rate: 12.5, start: "08:00", end: "16:00", workAddress: "Tesco Port Glasgow", travelCost: 5.6, travelMode: "driving", distanceKm: 6 }),
  S({ date: "2026-09-20", employer: "tesco", rate: 12, start: "10:00", end: "18:00" }),
  S({ date: "2026-08-01", employer: "", rate: 15 }),
];
const employers = [{ name: "Tesco", rate: 12.75 }, { name: "Morrisons", rate: 12.2 }];

describe("recent employers", () => {
  it("most recently worked first, deduped case insensitively, then saved ones", () => {
    expect(recentEmployers(shifts, employers).map((e) => e.name)).toEqual(["Tesco", "Asda", "Morrisons"]);
  });
  it("saved employer rate wins over the shift's rate", () => {
    expect(recentEmployers(shifts, employers)[0].rate).toBe(12.75);
    expect(recentEmployers(shifts, employers)[1].rate).toBe(11.5);
  });
  it("respects the limit and handles nothing at all", () => {
    expect(recentEmployers(shifts, employers, 1)).toHaveLength(1);
    expect(recentEmployers([], [])).toEqual([]);
  });
  it("lastShiftFor picks the latest date", () => {
    expect(lastShiftFor("TESCO", shifts).date).toBe("2026-10-01");
    expect(lastShiftFor("", shifts)).toBeNull();
  });
});

describe("defaults for an employer", () => {
  it("rate from the employer list, times, workplace and travel from the last shift", () => {
    expect(defaultsForEmployer("Tesco", shifts, employers)).toEqual({
      rate: "12.75", start: "08:00", end: "16:00", workAddress: "Tesco Port Glasgow", travelMode: "driving", travelCost: "5.6", distanceKm: 6,
    });
  });
  it("falls back to the last shift's rate when the employer isn't saved", () => {
    expect(defaultsForEmployer("Asda", shifts, employers).rate).toBe("11.5");
  });
  it("saved employer never worked: rate only", () => {
    expect(defaultsForEmployer("Morrisons", shifts, employers)).toEqual({ rate: "12.2" });
  });
  it("travel is only reused together with its workplace", () => {
    const d = defaultsForEmployer("X", [S({ date: "2026-10-01", employer: "X", travelCost: 9 })], []);
    expect(d.travelCost).toBeUndefined();
    expect(d.workAddress).toBeUndefined();
  });
  it("unknown employer: nothing", () => {
    expect(defaultsForEmployer("Nobody", shifts, employers)).toEqual({});
  });
});

describe("new shift form", () => {
  it("returning user: last employer and its defaults, dated today", () => {
    const f = initialNewShift({ shifts, employers, today: "2026-10-06", lastWorkAddress: "Somewhere" });
    expect(f).toMatchObject({ date: "2026-10-06", employer: "Tesco", rate: "12.75", start: "08:00", end: "16:00", workAddress: "Tesco Port Glasgow", travelCost: "5.6", paid: false, payday: "" });
  });
  it("first time user: blank form with the old defaults", () => {
    const f = initialNewShift({ shifts: [], employers: [], today: "2026-10-06", lastWorkAddress: "" });
    expect(f).toEqual(blankForm("2026-10-06", ""));
    expect(f).toMatchObject({ start: "09:00", end: "17:00", rate: "", travelCost: "0", employer: "" });
  });
});

describe("changing employer", () => {
  const base = initialNewShift({ shifts, employers, today: "2026-10-06" });
  it("fills the new employer's defaults", () => {
    expect(applyEmployer(base, "Asda", { shifts, employers })).toMatchObject({ employer: "Asda", rate: "11.5", start: "06:00", workAddress: "Asda Greenock", travelCost: "4.2", travelMode: "transit" });
  });
  it("never overwrites fields the user changed", () => {
    const edited = { ...base, start: "07:00", rate: "14" };
    const f = applyEmployer(edited, "Asda", { shifts, employers, touched: new Set(["start", "rate"]) });
    expect(f.start).toBe("07:00");
    expect(f.rate).toBe("14");
    expect(f.end).toBe("14:00");
  });
  it("doesn't carry the previous employer's rate, workplace or travel to one with no record", () => {
    const f = applyEmployer(base, "New Place", { shifts, employers });
    expect(f).toMatchObject({ employer: "New Place", rate: "", workAddress: "", travelCost: "0", distanceKm: null });
  });
  it("one off (no employer) clears the rate so it must be entered", () => {
    expect(applyEmployer(base, "", { shifts, employers }).rate).toBe("");
  });
  it("editing an existing shift only updates the rate (previous behaviour)", () => {
    const f = applyEmployer(formFromShift(shifts[1]), "Asda", { shifts, employers, rateOnly: true });
    expect(f).toMatchObject({ employer: "Asda", rate: "11.5", start: "08:00", workAddress: "Tesco Port Glasgow", travelCost: "5.6" });
  });
});

describe("helpers", () => {
  it("formFromShift keeps every saved value", () => {
    expect(formFromShift({ ...shifts[1], payday: "2026-10-10", paid: true, notes: "n" })).toMatchObject({ rate: "12.5", payday: "2026-10-10", paid: true, notes: "n", travelCost: "5.6", distanceKm: 6 });
  });
  it("quick dates cross month ends", () => {
    expect(quickDates("2026-10-31")).toEqual([{ label: "Today", value: "2026-10-31" }, { label: "Tomorrow", value: "2026-11-01" }]);
  });
});
