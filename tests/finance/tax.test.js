// ZC 023: UK tax and NI estimate. These lock down the CURRENT product rules.
// Assumptions (stated by the estimator itself): annual figures, employee
// Class 1 NI or self employed Class 4, tax code and student loan from the
// profile, pension as a % of shift earnings. Estimates only, not PAYE.
import { describe, it, expect } from "vitest";
import { estimateTax } from "../../src/utils/taxUtils.js";
import { taxEstimateForShifts, taxYearGross } from "../../src/lib/finance/tax.js";
import { taxYearFor } from "../../src/lib/finance/dates.js";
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
  it("FIXED: £20,000 uses the 2026/27 Scottish bands (was £1,462.94 on 2024/25 bands)", () => {
    const t = estimateTax(20000, 0, "scotland");
    // starter 12,570–16,537 at 19% (£753.73) + basic 16,537–20,000 at 20% (£692.60)
    expect(r2(t.estimatedIncomeTax)).toBe(1446.33);
    expect(r2(t.estimatedNI)).toBe(594.4); // NI is UK wide
    expect(t.ratesYear).toBe("2026-27");
  });

  it("£40,000 reaches the intermediate rate (21%)", () => {
    // 3,967 × 19% + 12,989 × 20% + 10,474 × 21%
    expect(r2(estimateTax(40000, 0, "scotland").estimatedIncomeTax)).toBe(5551.07);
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
  it("FIXED: Plan 2 uses the 2026/27 £29,385 threshold (was £243.45 on £27,295)", () => {
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "plan2" }).estimatedStudentLoan)).toBe(55.35);
  });
  it("FIXED: Plan 1 uses the 2026/27 £26,900 threshold (was £450.90 on £24,990)", () => {
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "plan1" }).estimatedStudentLoan)).toBe(279);
  });
  it("Plan 4, Plan 5 and postgraduate 2026/27 thresholds", () => {
    expect(r2(estimateTax(35000, 0, "rest_of_uk", { studentLoan: "plan4" }).estimatedStudentLoan)).toBe(108.45);
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "plan5" }).estimatedStudentLoan)).toBe(450);
    expect(r2(estimateTax(30000, 0, "rest_of_uk", { studentLoan: "postgrad" }).estimatedStudentLoan)).toBe(540);
  });
  it("an unknown tax year falls back to the latest rates", () => {
    expect(estimateTax(20000, 0, "rest_of_uk", { taxYear: "2031-32" }).ratesYear).toBe("2026-27");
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

  it("FIXED: only the current tax year counts (was £36,000: every shift ever)", () => {
    const t = taxEstimateForShifts(shifts, profile, "2026-10-06");
    expect(t.grossEarnings).toBe(12000);
    expect(t.taxYear).toEqual({ key: "2026-27", start: "2026-04-06", end: "2027-04-05" });
    expect(t.shiftCount).toBe(1);
    expect(t.estimatedIncomeTax).toBe(0); // £12,000 is under the allowance
  });

  it("shifts already scheduled later in the same tax year are included", () => {
    const withScheduled = enrichShifts([
      { date: "2026-05-01", hours: 1000, rate: 12 },
      { date: "2027-03-01", hours: 500, rate: 12 }, // scheduled, still 2026/27
    ]);
    expect(taxEstimateForShifts(withScheduled, profile, "2026-10-06").grossEarnings).toBe(18000);
  });

  it("tax year boundaries: 6 April to 5 April inclusive", () => {
    const edge = enrichShifts([
      { date: "2026-04-05", hours: 1, rate: 100 }, // 2025/26
      { date: "2026-04-06", hours: 1, rate: 10 }, // first day of 2026/27
      { date: "2027-04-05", hours: 1, rate: 1 }, // last day of 2026/27
      { date: "2027-04-06", hours: 1, rate: 1000 }, // 2027/28
    ]);
    expect(taxYearGross(edge, "2026-10-06")).toBe(11);
    expect(taxYearGross(edge, "2026-04-05")).toBe(100); // on 5 April it's still 2025/26
  });

  it("taxYearFor", () => {
    expect(taxYearFor("2026-04-05").key).toBe("2025-26");
    expect(taxYearFor("2026-04-06").key).toBe("2026-27");
    expect(taxYearFor("2027-01-15")).toEqual({ key: "2026-27", start: "2026-04-06", end: "2027-04-05" });
    expect(taxYearFor("2099-12-31").key).toBe("2099-00");
  });

  it("no profile, or tax skipped, gives no estimate", () => {
    expect(taxEstimateForShifts(shifts, null, "2026-10-06")).toBeNull();
    expect(taxEstimateForShifts(shifts, { ...profile, tax_region: "skip" }, "2026-10-06")).toBeNull();
  });
});
