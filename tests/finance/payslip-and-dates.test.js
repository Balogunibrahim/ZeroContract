// Payslip pay periods (audit fix 3) and UK "today" (audit fix 2).
import { describe, it, expect } from "vitest";
import {
  shiftsForPeriod,
  comparePayslip,
  paydaysFor,
  defaultPayPeriod,
  describePeriod,
} from "../../src/lib/finance/payslip.js";
import { todayISO, daysBetween } from "../../src/lib/finance/dates.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const shifts = enrichShifts([
  { id: 1, date: "2026-08-28", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-09-05" },
  { id: 2, date: "2026-09-02", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-09-05" },
  { id: 3, date: "2026-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-10-03" },
  { id: 4, date: "2026-09-21", hours: 6, rate: 11, employer: "Asda", payday: "2026-10-03" },
  { id: 5, date: "2026-10-01", hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-10-03" },
  { id: 6, date: "2026-09-25", hours: 4, rate: 12.5, employer: "Tesco", payday: null },
]);
const dates = (list) => list.map((s) => s.date);

describe("payslip pay period (FIXED: was calendar month of the shift date)", () => {
  it("a payday picks exactly the shifts paid on that payslip", () => {
    // Before: 'last month' gave 2 Sep + 20 Sep (+25 Sep): the wrong shifts
    // for both the 5 Sep and the 3 Oct payslip.
    expect(dates(shiftsForPeriod(shifts, { employer: "Tesco", period: { type: "payday", payday: "2026-10-03" } }))).toEqual(["2026-09-20", "2026-10-01"]);
    expect(dates(shiftsForPeriod(shifts, { employer: "Tesco", period: { type: "payday", payday: "2026-09-05" } }))).toEqual(["2026-08-28", "2026-09-02"]);
  });

  it("only the chosen employer", () => {
    expect(dates(shiftsForPeriod(shifts, { employer: "Asda", period: { type: "payday", payday: "2026-10-03" } }))).toEqual(["2026-09-21"]);
  });

  it("a date range (inclusive) covers shifts with no payday recorded", () => {
    const r = shiftsForPeriod(shifts, { employer: "Tesco", period: { type: "range", start: "2026-09-02", end: "2026-09-25" } });
    expect(dates(r)).toEqual(["2026-09-02", "2026-09-20", "2026-09-25"]);
  });

  it("an incomplete range or no period matches nothing (never 'all time' by accident)", () => {
    expect(shiftsForPeriod(shifts, { employer: "Tesco", period: { type: "range", start: "2026-09-01", end: "" } })).toEqual([]);
    expect(shiftsForPeriod(shifts, { employer: "Tesco", period: null })).toEqual([]);
  });

  it("paydays listed newest first, per employer", () => {
    expect(paydaysFor(shifts, "Tesco")).toEqual(["2026-10-03", "2026-09-05"]);
    expect(paydaysFor(shifts, "Asda")).toEqual(["2026-10-03"]);
  });

  it("default period: latest payday on or before today", () => {
    expect(defaultPayPeriod(shifts, "Tesco", "2026-10-06")).toEqual({ type: "payday", payday: "2026-10-03" });
    expect(defaultPayPeriod(shifts, "Tesco", "2026-09-10")).toEqual({ type: "payday", payday: "2026-09-05" });
  });

  it("default period with no past payday: latest recorded payday", () => {
    expect(defaultPayPeriod(shifts, "Tesco", "2026-09-01")).toEqual({ type: "payday", payday: "2026-10-03" });
  });

  it("default period with no paydays at all: last month's dates, editable", () => {
    expect(defaultPayPeriod([], "Tesco", "2026-10-06")).toEqual({ type: "range", start: "2026-09-01", end: "2026-09-30" });
    expect(defaultPayPeriod([], "Tesco", "2026-01-15")).toEqual({ type: "range", start: "2025-12-01", end: "2025-12-31" });
    expect(defaultPayPeriod([], "Tesco", "2028-03-10")).toEqual({ type: "range", start: "2028-02-01", end: "2028-02-29" });
  });

  it("describes the period in plain English", () => {
    expect(describePeriod({ type: "payday", payday: "2026-10-03" })).toBe("the payslip paid on 3 Oct 2026");
    // UK English may write September as "Sep" or "Sept" depending on the browser.
    expect(describePeriod({ type: "range", start: "2026-09-01", end: "2026-09-30" })).toMatch(/^shifts from 1 Sept? 2026 to 30 Sept? 2026$/);
  });
});

describe("comparePayslip (unchanged rules: £1 tolerance)", () => {
  const paid3Oct = shiftsForPeriod(shifts, { employer: "Tesco", period: { type: "payday", payday: "2026-10-03" } }); // £200, 16h

  it("within £1 is a match", () => {
    expect(comparePayslip(paid3Oct, { gross: "199.50", hoursPaid: "" }).kind).toBe("ok");
    expect(comparePayslip(paid3Oct, { gross: "201", hoursPaid: "" }).kind).toBe("ok");
  });
  it("less than recorded", () => {
    expect(comparePayslip(paid3Oct, { gross: "150", hoursPaid: "12" })).toMatchObject({ kind: "under", diff: -50, expectedGross: 200, expectedHours: 16, hoursDiff: -4 });
  });
  it("more than recorded", () => {
    expect(comparePayslip(paid3Oct, { gross: "250", hoursPaid: "" })).toMatchObject({ kind: "over", diff: 50, hoursDiff: null });
  });
  it("nothing to compare without a gross figure or without shifts", () => {
    expect(comparePayslip(paid3Oct, { gross: "", hoursPaid: "" }).kind).toBeNull();
    expect(comparePayslip([], { gross: "100", hoursPaid: "" }).kind).toBeNull();
  });
});

describe("today is the UK date (FIXED: was UTC)", () => {
  it("normal daytime", () => {
    expect(todayISO(new Date("2026-10-06T12:00:00Z"))).toBe("2026-10-06");
  });
  it("00:30 in summer (BST) is already the next day (was yesterday)", () => {
    // 2 July 2026 00:30 BST = 1 July 23:30 UTC
    expect(todayISO(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
  });
  it("in winter (GMT) UK and UTC dates agree", () => {
    expect(todayISO(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
    expect(todayISO(new Date("2027-01-01T00:30:00Z"))).toBe("2027-01-01");
  });
  it("around the clocks going forward (29 March 2026)", () => {
    expect(todayISO(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-28"); // still GMT
    expect(todayISO(new Date("2026-03-29T23:30:00Z"))).toBe("2026-03-30"); // now BST
  });
  it("days between dates ignores clock changes", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(daysBetween("2026-10-06", "2026-10-03")).toBe(-3);
  });
});
