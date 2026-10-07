// ZC 070: Money periods and summary (built on the existing engine).
import { describe, it, expect } from "vitest";
import { monthRange, weekRangeAt, allPaydays, defaultPayday, resolvePeriod, shiftsInPeriod, moneySummary, PERIODS } from "../../src/lib/finance/money.js";
import { enrichShifts, summariseShifts, realHourlyRate } from "../../src/lib/finance/shifts.js";

const TODAY = "2026-10-07";
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });

describe("periods", () => {
  it("the four filters from the spec", () => {
    expect(PERIODS.map((p) => p.label)).toEqual(["Week", "Month", "Pay period", "Custom"]);
  });
  it("months, including year ends and short months", () => {
    expect(monthRange(TODAY)).toEqual({ start: "2026-10-01", end: "2026-10-31" });
    expect(monthRange(TODAY, -8)).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthRange(TODAY, 3)).toEqual({ start: "2027-01-01", end: "2027-01-31" });
    expect(monthRange("2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });
  it("weeks honour the week start and move by whole weeks", () => {
    expect(weekRangeAt(TODAY)).toEqual({ start: "2026-10-05", end: "2026-10-11" });
    expect(weekRangeAt(TODAY, "Sun")).toEqual({ start: "2026-10-04", end: "2026-10-10" });
    expect(weekRangeAt(TODAY, "Mon", -1)).toEqual({ start: "2026-09-28", end: "2026-10-04" });
  });
  it("custom range must be complete and in order", () => {
    expect(resolvePeriod({ kind: "custom", today: TODAY, custom: { start: "2026-10-01", end: "2026-10-03" } })).toEqual({ type: "range", start: "2026-10-01", end: "2026-10-03" });
    expect(resolvePeriod({ kind: "custom", today: TODAY, custom: { start: "2026-10-05", end: "2026-10-01" } })).toBeNull();
    expect(resolvePeriod({ kind: "custom", today: TODAY, custom: { start: "2026-10-05" } })).toBeNull();
  });
  it("pay period needs a payday", () => {
    expect(resolvePeriod({ kind: "pay", today: TODAY, payday: "2026-10-10" })).toEqual({ type: "payday", payday: "2026-10-10" });
    expect(resolvePeriod({ kind: "pay", today: TODAY })).toBeNull();
  });
});

describe("pay periods use the payslip engine", () => {
  const shifts = enrichShifts([
    S({ id: 1, date: "2026-09-20", payday: "2026-09-26", employer: "Asda" }),
    S({ id: 2, date: "2026-09-29", payday: "2026-10-10" }),
    S({ id: 3, date: "2026-10-02", payday: "2026-10-10" }),
    S({ id: 4, date: "2026-10-12", payday: "2026-10-24" }),
    S({ id: 5, date: "2026-10-01" }),
  ]);
  it("paydays newest first, across employers", () => {
    expect(allPaydays(shifts)).toEqual(["2026-10-24", "2026-10-10", "2026-09-26"]);
  });
  it("defaults to the next payday to come", () => {
    expect(defaultPayday(shifts, TODAY)).toBe("2026-10-10");
    expect(defaultPayday(shifts, "2026-10-30")).toBe("2026-10-24");
    expect(defaultPayday([], TODAY)).toBeNull();
  });
  it("a pay period is the shifts paid on that payday (even across months)", () => {
    expect(shiftsInPeriod(shifts, { type: "payday", payday: "2026-10-10" }).map((s) => s.id)).toEqual([2, 3]);
    expect(shiftsInPeriod(shifts, { type: "range", start: "2026-10-01", end: "2026-10-31" }).map((s) => s.id)).toEqual([5, 3, 4]);
    expect(shiftsInPeriod(shifts, null)).toEqual([]);
  });
});

describe("money summary", () => {
  const shifts = enrichShifts([
    S({ id: 1, date: "2026-10-01", paid: true, travelCost: 5.6 }), // £100 paid
    S({ id: 2, date: "2026-10-02", hours: 6, travelCost: 5.6 }), // £75 unpaid
    S({ id: 3, date: "2026-10-05", hours: 4 }), // £50 unpaid
    S({ id: 4, date: TODAY, travelCost: 4 }), // £100 expected
    S({ id: 5, date: "2026-10-20" }), // £100 expected
  ]);
  const m = moneySummary(shifts, TODAY);

  it("earned, expected, unpaid and paid match the app's existing totals", () => {
    const base = summariseShifts(shifts, TODAY);
    expect(m.earned).toBe(base.totalEarned);
    expect(m.expected).toBe(base.totalUpcoming);
    expect(m.unpaid).toBe(base.totalUnpaid);
    expect(m).toMatchObject({ earned: 225, expected: 200, unpaid: 125, paid: 100 });
  });
  it("counts and hours", () => {
    expect(m).toMatchObject({ workedCount: 3, scheduledCount: 2, hoursWorked: 18, hoursScheduled: 16, unpaidCount: 2, paidCount: 1, total: 5 });
    expect(m.unpaidShifts.map((s) => s.id)).toEqual([2, 3]);
  });
  it("travel: all travel in the period, and travel on worked shifts for the real rate", () => {
    expect(m.travel).toBe(15.2);
    expect(m.travelWorked).toBe(11.2);
    expect(m.travelShare).toBeCloseTo(11.2 / 225, 10);
  });
  it("real hourly rate is the existing realHourlyRate on worked shifts", () => {
    expect(m.realRate).toBe(Math.round(realHourlyRate(225, 11.2, 18) * 100) / 100);
    expect(m.realRate).toBe(11.88);
  });
  it("nothing worked yet: no real rate or travel share, no NaN", () => {
    const f = moneySummary(enrichShifts([S({ id: 9, date: "2026-10-20" })]), TODAY);
    expect(f).toMatchObject({ earned: 0, expected: 100, realRate: null, travelShare: null });
    expect(moneySummary([], TODAY)).toMatchObject({ earned: 0, expected: 0, unpaid: 0, paid: 0, total: 0, realRate: null });
  });
});

describe("travel share percentage comes from the engine", () => {
  it("rounded percent of earned", () => {
    const m = moneySummary(enrichShifts([S({ id: 1, date: "2026-10-01", travelCost: 10 })]), TODAY);
    expect(m.travelSharePct).toBe(10);
    expect(moneySummary([], TODAY).travelSharePct).toBeNull();
  });
});
