// ZC 071: earnings breakdown, period tax share, and maths moved out of the UI.
import { describe, it, expect } from "vitest";
import { periodTaxShare, earningsBreakdown, takeHomeSplit, offerNet } from "../../src/lib/finance/breakdown.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { enrichShifts, realHourlyRate } from "../../src/lib/finance/shifts.js";
import { travelStats, travelByWeek } from "../../src/lib/finance/travel.js";
import { estimateTax } from "../../src/utils/taxUtils.js";

const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 15, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });
const profile = { tax_region: "rest_of_uk", other_income: 15000, settings: {} };
// 60 shifts in the 2026/27 tax year: £7,200 gross on top of £15,000 other income, so tax and NI apply.
const year = enrichShifts(Array.from({ length: 60 }, (_, i) => S({ id: i + 1, date: `2026-${String(5 + Math.floor(i / 10)).padStart(2, "0")}-${String(1 + (i % 10) * 2).padStart(2, "0")}` })));
const est = taxEstimateForShifts(year, profile, "2026-10-07");

describe("period tax share", () => {
  it("the whole tax year adds back up to the tax year estimate", () => {
    const p = periodTaxShare({ allShifts: year, selected: year, profile });
    expect(est.estimatedIncomeTax).toBeGreaterThan(0);
    expect(p.gross).toBe(Math.round(est.grossEarnings * 100) / 100);
    expect(p.incomeTax).toBeCloseTo(est.estimatedIncomeTax, 2);
    expect(p.ni).toBeCloseTo(est.estimatedNI, 2);
    expect(p.takeHome).toBeCloseTo(est.estimatedTakeHome, 1);
    expect(p.taxYears).toEqual(["2026-27"]);
  });
  it("is proportional to what the period earns", () => {
    const tenth = year.slice(0, 6);
    const p = periodTaxShare({ allShifts: year, selected: tenth, profile });
    expect(p.gross).toBe(720);
    expect(p.incomeTax).toBeCloseTo(est.estimatedIncomeTax / 10, 2);
    expect(p.ni).toBeCloseTo(est.estimatedNI / 10, 2);
    expect(p.takeHome).toBeCloseTo(720 - p.incomeTax - p.ni - p.studentLoan - p.pension, 2);
  });
  it("a period across two tax years takes its share from each year", () => {
    const all = enrichShifts([S({ id: 1, date: "2026-04-04" }), S({ id: 2, date: "2026-04-07" }), ...year.map((s) => ({ ...s, id: s.id + 100 }))]);
    const p = periodTaxShare({ allShifts: all, selected: all.slice(0, 2), profile });
    expect(p.taxYears).toEqual(["2025-26", "2026-27"]);
    expect(p.gross).toBe(240);
  });
  it("no estimate without a tax region", () => {
    expect(periodTaxShare({ allShifts: year, selected: year, profile: { tax_region: "skip" } })).toBeNull();
    expect(periodTaxShare({ allShifts: year, selected: year, profile: null })).toBeNull();
  });
  it("empty period is all zeros", () => {
    expect(periodTaxShare({ allShifts: year, selected: [], profile })).toMatchObject({ gross: 0, incomeTax: 0, takeHome: 0, taxYears: [] });
  });
});

describe("earnings breakdown", () => {
  const sel = enrichShifts([S({ id: 1, date: "2026-10-01", travelCost: 6 }), S({ id: 2, date: "2026-10-09", hours: 4, travelCost: 4 })]);
  const b = earningsBreakdown({ allShifts: [...year, ...sel], selected: sel, profile });
  it("gross, travel, hours and real hourly rate from the engine", () => {
    expect(b).toMatchObject({ gross: 180, travel: 10, hours: 12, shiftCount: 2 });
    expect(b.realRate).toBe(Math.round(realHourlyRate(180, 10, 12) * 100) / 100);
  });
  it("effective hourly rate is take home less travel, per hour", () => {
    expect(b.afterTravel).toBeCloseTo(b.tax.takeHome - 10, 2);
    expect(b.effectiveRate).toBe(Math.round(realHourlyRate(b.tax.takeHome, 10, 12) * 100) / 100);
    expect(b.effectiveRate).toBeLessThan(b.realRate);
  });
  it("without a tax estimate there is no take home or effective rate", () => {
    const n = earningsBreakdown({ allShifts: sel, selected: sel, profile: null });
    expect(n).toMatchObject({ tax: null, afterTravel: null, effectiveRate: null, gross: 180 });
  });
  it("no hours: no rates, no NaN", () => {
    expect(earningsBreakdown({ allShifts: [], selected: [], profile })).toMatchObject({ gross: 0, realRate: null, effectiveRate: null });
  });
});

describe("maths moved out of the UI gives the same results", () => {
  it("take home split (Money card)", () => {
    const s = takeHomeSplit(est);
    expect(s.keepPence).toBe(Math.round((est.estimatedTakeHome / est.grossEarnings) * 100));
    expect(s.effectivePct).toBe(Math.round(est.effectiveRate * 1000) / 10);
    expect(s.parts.map((p) => p.key)).toEqual(["home", "tax", "ni"]);
    expect(s.parts[0].pct).toBeCloseTo((est.estimatedTakeHome / est.grossEarnings) * 100, 6);
    expect(takeHomeSplit(null)).toMatchObject({ gross: 0, keepPence: null });
  });
  it("compare shifts net matches the previous inline formula", () => {
    const opts = { taxCode: undefined, employment: undefined, studentLoan: undefined, pensionPct: undefined };
    const r = offerNet({ gross: 100, hours: 8, travelCost: 5, baseIncome: 20000, region: "rest_of_uk", taxOpts: opts });
    const deduction = Math.max(0, estimateTax(20100, 0, "rest_of_uk", opts).totalDeductions - estimateTax(20000, 0, "rest_of_uk", opts).totalDeductions);
    expect(r.deduction).toBe(deduction);
    expect(r.net).toBe(100 - deduction - 5);
    expect(r.netPerHour).toBe((100 - deduction - 5) / 8);
    expect(offerNet({ gross: 0, hours: 0, travelCost: 0, baseIncome: 0, region: "rest_of_uk", taxOpts: opts }).netPerHour).toBe(0);
  });
  it("travel page stats", () => {
    const t = [{ travelCost: 5.6, travelMode: "driving" }, { travelCost: 4, travelMode: "transit" }, { travelCost: 2, travelMode: null }];
    expect(travelStats(t, 11.6, 200, 24)).toEqual({ count: 3, perShift: 11.6 / 3, perHour: 11.6 / 24, sharePct: 6, modeTotals: { driving: 7.6, transit: 4, walking: 0 } });
    expect(travelStats([], 0, 0, 0)).toMatchObject({ count: 0, perShift: 0, perHour: 0, sharePct: null });
  });
  it("travel by week", () => {
    const t = [{ date: "2026-10-06", travelCost: 5 }, { date: "2026-10-07", travelCost: 2 }, { date: "2026-09-01", travelCost: 9 }];
    expect(travelByWeek(t, ["2026-09-28", "2026-10-05"], (d) => (d >= "2026-10-05" ? "2026-10-05" : d >= "2026-09-28" ? "2026-09-28" : "old"))).toEqual([0, 7]);
  });
});
