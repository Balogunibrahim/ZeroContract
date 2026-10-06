// ZC 023: UK tax and NI estimate. These lock down the CURRENT product rules.
// Assumptions (stated by the estimator itself): annual figures, employee
// Class 1 NI or self employed Class 4, tax code and student loan from the
// profile, pension as a % of shift earnings. Estimates only, not PAYE.
import { describe, it, expect } from "vitest";
import { estimateTax } from "../../src/utils/taxUtils.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const r2 = (n) => Math.round(n * 100) / 100;

describe("England, Wales and NI (rest_of_uk)", () => {
  it("£20,000 with the standard allowance", () => {
    const t = estimateTax(20000, 0, "rest_of_uk");
    expect(r2(t.estimatedIncomeTax)).toBe(1486); // (20,000 − 12,570) × 20%
    expect(r2(t.estimatedNI)).toBe(594.4); // 7,430 × 8%
    expect(r2(t.estimatedTakeHome)).toBe(17919.6);
  });

  it("£60,000 crosses into the higher rate", () => {
    const t = estimateTax(60000, 0, "rest_of_uk");
    expect(r2(t.estimatedIncomeTax)).toBe(11432); // 37,700 × 20% + 9,730 × 40%
    expect(r2(t.estimatedNI)).toBe(3210.6); // 37,700 × 8% + 9,730 × 2%
  });

  it("below the allowance pays nothing", () => {
    const t = estimateTax(12000, 0, "rest_of_uk");
    expect(t.totalDeductions).toBe(0);
    expect(t.estimatedTakeHome).toBe(12000);
  });

  it("KNOWN LIMITATION: above £100k the higher rate starts at £50,270 instead of moving down with the allowance", () => {
    // HMRC would give £33,432 (basic band stays £37,700 wide). Not one of the
    // three audit fixes, so it is recorded here rather than changed.
    expect(r2(estimateTax(110000, 0, "rest_of_uk").estimatedIncomeTax)).toBe(32432);
  });
});

describe("Scotland", () => {
  it("CURRENT: £20,000 uses 2024/25 Scottish bands (to be fixed: should be 2026/27)", () => {
    const t = estimateTax(20000, 0, "scotland");
    // starter 12,570–14,876 at 19% + basic 14,876–20,000 at 20%
    expect(r2(t.estimatedIncomeTax)).toBe(1462.94);
    expect(r2(t.estimatedNI)).toBe(594.4); // NI is UK wide
  });
});

describe("tax codes", () => {
  it("1100L lowers the allowance to £11,000", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { taxCode: "1100L" }).estimatedIncomeTax)).toBe(1800);
  });
  it("K100 adds £1,000 to taxable income", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { taxCode: "K100" }).estimatedIncomeTax)).toBe(4200);
  });
  it("BR taxes all shift earnings at 20%", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { taxCode: "BR" }).estimatedIncomeTax)).toBe(4000);
  });
  it("D0 taxes all shift earnings at 40%", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { taxCode: "D0" }).estimatedIncomeTax)).toBe(8000);
  });
  it("NT means no income tax", () => {
    expect(estimateTax(20000, 0, "rest_of_uk", { taxCode: "NT" }).estimatedIncomeTax).toBe(0);
  });
  it("lower case and spaces are accepted", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { taxCode: " 1100l " }).estimatedIncomeTax)).toBe(1800);
  });
});

describe("student loan, pension, self employment, other income", () => {
  it("CURRENT: Plan 2 uses the old £27,295 threshold (to be fixed: £29,385 for 2026/27)", () => {
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "plan2" }).estimatedStudentLoan)).toBe(243.45);
  });
  it("CURRENT: Plan 1 uses the old £24,990 threshold (to be fixed: £26,900 for 2026/27)", () => {
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "plan1" }).estimatedStudentLoan)).toBe(450.9);
  });
  it("pension % reduces taxable income and take home", () => {
    const t = estimateTax(20000, 0, "rest_of_uk", { pensionPct: 5 });
    expect(t.estimatedPension).toBe(1000);
    expect(r2(t.estimatedIncomeTax)).toBe(1286);
    expect(r2(t.estimatedTakeHome)).toBe(17119.6);
  });
  it("self employed pays Class 4 NI at 6%", () => {
    expect(r2(estimateTax(20000, 0, "rest_of_uk", { employment: "self_employed" }).estimatedNI)).toBe(445.8);
  });
  it("other income pushes up the rate; deductions are shared in proportion", () => {
    const t = estimateTax(10000, 10000, "rest_of_uk");
    expect(r2(t.estimatedIncomeTax)).toBe(743); // half of £1,486
    expect(r2(t.estimatedNI)).toBe(297.2);
  });
  it("'skip' region gives no estimate", () => {
    expect(estimateTax(20000, 0, "skip")).toBeNull();
  });
});

describe("which shifts the app's estimate covers", () => {
  const profile = { tax_region: "rest_of_uk", other_income: 0, settings: {} };
  const shifts = enrichShifts([
    { date: "2025-06-01", hours: 1000, rate: 12 }, // previous tax year: £12,000
    { date: "2026-05-01", hours: 1000, rate: 12 }, // this tax year: £12,000
    { date: "2027-05-01", hours: 1000, rate: 12 }, // next tax year: £12,000
  ]);

  it("CURRENT: adds up every shift ever logged as one year's income (to be fixed)", () => {
    expect(taxEstimateForShifts(shifts, profile).grossEarnings).toBe(36000);
  });

  it("no profile, or tax skipped, gives no estimate", () => {
    expect(taxEstimateForShifts(shifts, null)).toBeNull();
    expect(taxEstimateForShifts(shifts, { ...profile, tax_region: "skip" })).toBeNull();
  });
});
