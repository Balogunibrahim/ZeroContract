// Payslip comparison and "today" handling: CURRENT behaviour baseline.
import { describe, it, expect } from "vitest";
import { shiftsForPeriod, comparePayslip } from "../../src/lib/finance/payslip.js";
import { todayISO } from "../../src/lib/finance/dates.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const shifts = enrichShifts([
  { date: "2026-08-28", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-09-05" },
  { date: "2026-09-02", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-09-05" },
  { date: "2026-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-10-03" },
  { date: "2026-09-21", hours: 6, rate: 11, employer: "Asda", payday: "2026-10-03" },
  { date: "2026-10-01", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-10-03" },
]);
const NOW = new Date(2026, 9, 6, 12); // 6 Oct 2026, local time

describe("payslip period matching", () => {
  it("CURRENT: 'last month' = shifts dated in September, regardless of pay date (to be fixed)", () => {
    const m = shiftsForPeriod(shifts, { employer: "Tesco", period: "lastMonth", now: NOW });
    expect(m.map((s) => s.date)).toEqual(["2026-09-02", "2026-09-20"]);
    // The payslip paid on 3 Oct actually covers 20 Sep and 1 Oct, and the
    // 2 Sep shift was on the 5 Sep payslip.
  });

  it("'this month' and 'all time'", () => {
    expect(shiftsForPeriod(shifts, { employer: "Tesco", period: "thisMonth", now: NOW }).map((s) => s.date)).toEqual(["2026-10-01"]);
    expect(shiftsForPeriod(shifts, { employer: "Tesco", period: "all", now: NOW })).toHaveLength(4);
  });

  it("only the chosen employer", () => {
    expect(shiftsForPeriod(shifts, { employer: "Asda", period: "all", now: NOW }).map((s) => s.date)).toEqual(["2026-09-21"]);
  });
});

describe("comparePayslip", () => {
  const two = shifts.filter((s) => s.employer === "Tesco").slice(0, 2); // £200, 16h

  it("within £1 is a match", () => {
    expect(comparePayslip(two, { gross: "199.50", hoursPaid: "" }).kind).toBe("ok");
    expect(comparePayslip(two, { gross: "201", hoursPaid: "" }).kind).toBe("ok");
  });
  it("less than recorded", () => {
    const r = comparePayslip(two, { gross: "150", hoursPaid: "12" });
    expect(r).toMatchObject({ kind: "under", diff: -50, expectedGross: 200, expectedHours: 16, hoursDiff: -4 });
  });
  it("more than recorded", () => {
    expect(comparePayslip(two, { gross: "250", hoursPaid: "" })).toMatchObject({ kind: "over", diff: 50, hoursDiff: null });
  });
  it("nothing to compare without a gross figure or without shifts", () => {
    expect(comparePayslip(two, { gross: "", hoursPaid: "" }).kind).toBeNull();
    expect(comparePayslip([], { gross: "100", hoursPaid: "" }).kind).toBeNull();
  });
});

describe("today", () => {
  it("normal daytime: the date is right", () => {
    expect(todayISO(new Date("2026-10-06T12:00:00Z"))).toBe("2026-10-06");
  });
  it("CURRENT: 00:30 UK time in summer still reports yesterday, because it uses UTC (to be fixed)", () => {
    // 2 July 2026 00:30 BST = 1 July 23:30 UTC
    expect(todayISO(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-01");
  });
});
