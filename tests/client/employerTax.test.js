// ZC 160 PR 1: employer specific, pay period tax estimates.
// Expected figures are worked by hand from the 2026/27 rates in lib/tax.js
// with payroll rounding (free pay up to the penny, taxable pay down to the
// pound, band limits up to the pound, tax down to the penny; NI to the
// penny; loans down to the pound). Week 27 = 5 to 11 Oct 2026.
import { describe, it, expect } from "vitest";
import { parseTaxCode, normaliseTaxCode, taxCodeError } from "../../src/lib/finance/taxCode.js";
import { estimatePayPeriod, periodNumber, periodBounds } from "../../src/lib/finance/paye.js";
import { REGIONS, bandWidths, ratesForDate } from "../../src/lib/finance/taxRegions.js";
import {
  TAX_PROFILE_DEFAULTS, newTaxProfileDraft, normaliseTaxProfile, validateTaxProfile, setTaxProfile, taxProfileOn,
  estimateEmployerPeriods, estimateByEmployer, employerTaxContext, taxFieldsFromPayslip, ESTIMATE_LABEL, ESTIMATE_DISCLAIMER,
} from "../../src/lib/finance/employerTax.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { estimateTax } from "../../src/utils/taxUtils.js";

const WEEK27 = "2026-10-11"; // last day of week 27
const profile = (o = {}) => normaliseTaxProfile({ ...TAX_PROFILE_DEFAULTS, taxCode: "S1257L", ...o });
const week = (gross, o, toDate) => estimatePayPeriod({ gross, payDate: WEEK27, profile: profile(o), toDate });
const employer = (name, tax, from = null) => setTaxProfile({ name, rate: 12.5 }, { ...TAX_PROFILE_DEFAULTS, ...tax }, from).employer;
const shift = (employerName, date, hours, rate = 12.5, extra = {}) => ({ id: `${employerName}-${date}-${hours}`, employer: employerName, date, start: "09:00", end: "17:00", hours, rate, ...extra });

describe("1 to 5: tax codes by region", () => {
  it("1. Scottish S1257L, weekly £525: starter and basic bands", () => {
    const e = week(525);
    // free pay 12,579/52 = 241.91; taxable 283; 77 at 19% + 206 at 20%
    expect(e.incomeTax).toBe(55.83);
    expect(e.nationalInsurance).toBe(22.64); // (525 - 242) x 8%
    expect(e.takeHome).toBe(446.53);
    expect(e.regionUsed).toBe("SCOTLAND");
    expect(e.warnings).toEqual([]);
  });

  it("2. Scottish SBR: everything at the Scottish basic rate (20%), no allowance", () => {
    expect(week(525, { taxCode: "SBR" }).incomeTax).toBe(105);
  });

  it("3. Scottish SD0: everything at the intermediate rate (21%)", () => {
    expect(week(525, { taxCode: "SD0" }).incomeTax).toBe(110.25);
    expect(week(525, { taxCode: "SD1" }).incomeTax).toBe(220.5); // higher 42%
  });

  it("4. Standard UK 1257L (England): 20% above the weekly allowance", () => {
    const e = week(525, { taxCode: "1257L", region: "ENGLAND" });
    expect(e.incomeTax).toBe(56.6); // 283 x 20%
    expect(e.regionUsed).toBe("ENGLAND");
  });

  it("5. BR (England): 20% of all pay; D0 40%", () => {
    expect(week(525, { taxCode: "BR", region: "ENGLAND" }).incomeTax).toBe(105);
    expect(week(525, { taxCode: "D0", region: "ENGLAND" }).incomeTax).toBe(210);
  });

  it("the code decides the rates: S1257L is Scottish even if the region says England (flagged)", () => {
    const e = week(525, { taxCode: "S1257L", region: "ENGLAND" });
    expect(e.incomeTax).toBe(55.83);
    expect(e.warnings).toContain("code_region_mismatch");
  });

  it("BR is not assumed to mean 20% of the year: it is a per period basic rate deduction", () => {
    expect(week(100, { taxCode: "SBR" }).incomeTax).toBe(20);
    expect(week(100).incomeTax).toBe(0); // under the weekly allowance with S1257L
  });

  it("0T, K and NT codes", () => {
    expect(week(525, { taxCode: "S0T" }).incomeTax).toBe(106.21); // 77 @19% + 250 @20% + 198 @21%
    expect(week(300, { taxCode: "SK100" }).incomeTax).toBe(63.03); // 300 + 19.41 → 319
    expect(week(525, { taxCode: "NT" }).incomeTax).toBe(0);
  });
});

describe("6, 7, 17: several employers, kept apart", () => {
  const tesco = employer("Tesco", { taxCode: "SBR" });
  const ross = employer("Ross", { taxCode: "S1257L" });
  const shifts = enrichShifts([shift("Tesco", "2026-10-06", 8, 15), shift("Ross", "2026-10-07", 8, 15)]); // £120 each

  it("6. two employers with different codes are estimated with their own codes", () => {
    const r = estimateByEmployer({ shifts, employers: [tesco, ross] });
    const t = r.employers.find((e) => e.name === "Tesco");
    const ro = r.employers.find((e) => e.name === "Ross");
    expect(t.totals.incomeTax).toBe(24); // 120 x 20%
    expect(ro.totals.incomeTax).toBe(0); // under the allowance
    expect(t.periods[0].estimate.taxCodeUsed).toBe("SBR");
    expect(ro.periods[0].estimate.taxCodeUsed).toBe("S1257L");
  });

  it("7. changing employer A never changes employer B", () => {
    const before = estimateByEmployer({ shifts, employers: [tesco, ross] }).employers.find((e) => e.name === "Ross").totals;
    const tescoD1 = employer("Tesco", { taxCode: "SD1" });
    const after = estimateByEmployer({ shifts, employers: [tescoD1, ross] }).employers.find((e) => e.name === "Ross").totals;
    expect(after).toEqual(before);
  });

  it("17. combined view adds the employers up", () => {
    const r = estimateByEmployer({ shifts, employers: [tesco, ross] });
    expect(r.combined.gross).toBe(240);
    expect(r.combined.incomeTax).toBe(24);
    expect(r.combined.takeHome).toBe(216);
    expect(r.combined.employerCount).toBe(2);
    expect(r.label).toBe(ESTIMATE_LABEL);
    expect(r.disclaimer).toBe("Estimate only. Your actual payslip may differ.");
  });

  it("each employer is a separate job for NI too (thresholds per employer)", () => {
    const big = enrichShifts([shift("Tesco", "2026-10-06", 20, 15), shift("Ross", "2026-10-07", 20, 15)]); // £300 each
    const r = estimateByEmployer({ shifts: big, employers: [tesco, ross] });
    for (const e of r.employers) expect(e.totals.nationalInsurance).toBe(4.64); // (300 - 242) x 8%
  });
});

describe("8, 20: employers without tax settings", () => {
  it("8. an existing employer with no tax settings keeps working: gross only, no tax guessed", () => {
    const shifts = enrichShifts([shift("Asda", "2026-10-06", 8)]);
    const r = estimateByEmployer({ shifts, employers: [{ name: "Asda", rate: 12.5 }] });
    expect(r.employers[0].hasTaxProfile).toBe(false);
    expect(r.employers[0].gross).toBe(100);
    expect(r.employers[0].periods).toEqual([]);
    expect(r.combined.grossNotEstimated).toBe(100);
    expect(r.combined.employerCount).toBe(0);
  });

  it("20. the existing annual estimate is unchanged (same figures as before this module)", () => {
    const profileRow = { tax_region: "scotland", other_income: 0, settings: { taxCode: "S1257L" } };
    const shifts = enrichShifts([shift("Tesco", "2026-06-01", 1600, 12.5)]); // £20,000
    const est = taxEstimateForShifts(shifts, profileRow, "2026-10-08");
    expect(round(est.estimatedIncomeTax)).toBe(1446.33);
    expect(est).toMatchObject(estimateTax(20000, 0, "scotland", { taxCode: "S1257L", taxYear: "2026-27" }));
    // Known annual engine behaviour, left alone in this PR (follow up ticket ZC 161, issue #52)
    expect(round(estimateTax(20000, 0, "scotland", { taxCode: "SBR", taxYear: "2026-27" }).estimatedIncomeTax)).toBe(1446.33);
  });
});
const round = (n) => Math.round(n * 100) / 100;

describe("9, 10: pay frequency", () => {
  it("9. weekly periods: week 27 runs 5 to 11 October 2026", () => {
    expect(periodNumber("WEEKLY", "2026-10-08")).toBe(27);
    expect(periodBounds("WEEKLY", "2026-10-08")).toEqual({ start: "2026-10-05", end: "2026-10-11", number: 27 });
    expect(periodNumber("WEEKLY", "2026-04-06")).toBe(1);
  });

  it("10. monthly: month 7 runs 6 Oct to 5 Nov, thresholds are monthly, not annual / 52", () => {
    expect(periodBounds("MONTHLY", "2026-10-20")).toEqual({ start: "2026-10-06", end: "2026-11-05", number: 7 });
    expect(periodNumber("MONTHLY", "2026-10-05")).toBe(6);
    const e = estimatePayPeriod({ gross: 2200, payDate: "2026-10-20", profile: profile({ payFrequency: "MONTHLY" }) });
    // free pay 1,048.25; taxable 1,151: 331 @19% + 820 @20%
    expect(e.incomeTax).toBe(226.89);
    expect(e.nationalInsurance).toBe(92.16); // (2200 - 1048) x 8%
    expect(e.period).toEqual({ frequency: "MONTHLY", number: 7, of: 12 });
  });

  it("fortnightly and four weekly thresholds", () => {
    const f = estimatePayPeriod({ gross: 1000, payDate: WEEK27, profile: profile({ payFrequency: "FORTNIGHTLY" }) });
    expect(f.nationalInsurance).toBe(41.28); // (1000 - 484) x 8%, weekly £242 x 2
    const four = estimatePayPeriod({ gross: 2000, payDate: WEEK27, profile: profile({ payFrequency: "FOUR_WEEKLY" }) });
    expect(four.nationalInsurance).toBe(82.56); // (2000 - 968) x 8%, weekly £242 x 4
  });
});

describe("11 to 13: loans and NI category", () => {
  it("11. student loan plan 2, monthly: 9% above £2,448.75, down to the pound", () => {
    const e = estimatePayPeriod({ gross: 3000, payDate: "2026-10-20", profile: profile({ payFrequency: "MONTHLY", studentLoanPlan: "Plan 2" }) });
    expect(e.studentLoan).toBe(49);
    expect(e.postgraduateLoan).toBe(0);
  });

  it("12. postgraduate loan: 6% above £1,750 a month, alongside plan 2", () => {
    const e = estimatePayPeriod({ gross: 3000, payDate: "2026-10-20", profile: profile({ payFrequency: "MONTHLY", studentLoanPlan: "PLAN_2", postgraduateLoan: true }) });
    expect(e.studentLoan).toBe(49);
    expect(e.postgraduateLoan).toBe(75);
    expect(e.takeHome).toBe(2327.58);
  });

  it("13. NI category C (over State Pension age) pays no employee NI; B reduced; unknown rejected", () => {
    expect(week(525, { niCategory: "C" }).nationalInsurance).toBe(0);
    expect(week(525, { niCategory: "B" }).nationalInsurance).toBe(5.24); // 283 x 1.85% = 5.2355
    expect(week(525, { niCategory: "Q" }).error).toBe("invalid_ni_category");
    expect(validateTaxProfile(profile({ niCategory: "Q" })).niCategory).toBe("invalid");
  });
});

describe("14 to 16: tax code input", () => {
  it("14. invalid codes are rejected, not guessed", () => {
    for (const bad of ["XYZ", "1257", "L1257", "D2", "SD4", "S1257LL", "1234567L", "0125L", "K0", "0L"]) {
      expect(parseTaxCode(bad).valid, bad).toBe(false);
    }
    expect(week(525, { taxCode: "XYZ" }).error).toBe("invalid_tax_code");
    expect(taxCodeError("XYZ")).toBe("Enter a valid UK tax code, like S1257L.");
    expect(taxCodeError("D2")).toBe("Enter a valid UK tax code, like S1257L.");
    expect(validateTaxProfile(profile({ taxCode: "nonsense" })).taxCode).toBe("invalid");
  });

  it("15. lowercase is normalised without changing the meaning", () => {
    expect(normaliseTaxCode("s1257l")).toBe("S1257L");
    expect(normaliseProfileCode("sbr")).toBe("SBR");
  });

  it("16. whitespace is trimmed and an emergency marker is kept (and honoured)", () => {
    expect(normaliseTaxCode("  S1257L ")).toBe("S1257L");
    expect(normaliseTaxCode("1257L W1")).toBe("1257LW1");
    const p = parseTaxCode(" 1257l m1 ");
    expect(p).toMatchObject({ valid: true, code: "1257LM1", kind: "allowance", allowanceNumber: 1257, emergency: true });
  });

  it("accepts the full range of legitimate codes", () => {
    for (const ok of ["S1257L", "SBR", "SD0", "SD1", "SD2", "SD3", "1257L", "BR", "D0", "D1", "0T", "S0T", "K475", "SK475", "C1257L", "CBR", "NT", "1100M", "1383N", "500T", "1257LX", "SNT", "12345L"]) {
      expect(parseTaxCode(ok).valid, ok).toBe(true);
    }
    expect(parseTaxCode("C1257L").region).toBe("WALES");
  });
});
const normaliseProfileCode = (c) => normaliseTaxProfile({ taxCode: c }).taxCode;

describe("18, 19: history and overnight shifts", () => {
  it("18. a code change from a date applies only from that date; older periods keep the old code", () => {
    let tesco = employer("Tesco", { taxCode: "S1257L" });
    tesco = setTaxProfile(tesco, { ...TAX_PROFILE_DEFAULTS, taxCode: "SBR" }, "2026-08-01").employer;
    expect(taxProfileOn(tesco, "2026-07-15").taxCode).toBe("S1257L");
    expect(taxProfileOn(tesco, "2026-08-01").taxCode).toBe("SBR");
    const shifts = enrichShifts([shift("Tesco", "2026-07-14", 8, 15), shift("Tesco", "2026-09-15", 8, 15)]);
    const r = estimateEmployerPeriods({ shifts, employer: tesco });
    expect(r.periods.map((p) => p.estimate.taxCodeUsed)).toEqual(["S1257L", "SBR"]);
    expect(r.periods.map((p) => p.estimate.incomeTax)).toEqual([0, 24]);
    expect(tesco.tax.versions).toHaveLength(2); // nothing overwritten
  });

  it("saving the same date again replaces that version only", () => {
    let e = employer("Tesco", { taxCode: "S1257L" });
    e = setTaxProfile(e, { ...TAX_PROFILE_DEFAULTS, taxCode: "SBR" }, "2026-08-01").employer;
    e = setTaxProfile(e, { ...TAX_PROFILE_DEFAULTS, taxCode: "SD0" }, "2026-08-01").employer;
    expect(e.tax.versions.map((v) => v.taxCode)).toEqual(["S1257L", "SD0"]);
  });

  it("invalid settings are not saved", () => {
    const e = { name: "Tesco", rate: 12 };
    const r = setTaxProfile(e, { ...TAX_PROFILE_DEFAULTS, taxCode: "XYZ" });
    expect(r.errors.taxCode).toBe("invalid");
    expect(r.employer).toBe(e);
  });

  it("19. an overnight shift (Sunday 20:00 to Monday 04:00) counts in the week it starts", () => {
    const tesco = employer("Tesco", { taxCode: "SBR" });
    const shifts = enrichShifts([shift("Tesco", "2026-10-11", 8, 15, { start: "20:00", end: "04:00" })]);
    const r = estimateEmployerPeriods({ shifts, employer: tesco });
    expect(r.periods).toHaveLength(1);
    expect(r.periods[0]).toMatchObject({ start: "2026-10-05", end: "2026-10-11", number: 27 });
    expect(r.periods[0].estimate.gross).toBe(120);
  });

  it("shifts in the same week are one pay period", () => {
    const tesco = employer("Tesco", { taxCode: "S1257L" });
    const shifts = enrichShifts([shift("Tesco", "2026-10-05", 20, 15), shift("Tesco", "2026-10-09", 15, 15)]); // 300 + 225
    const r = estimateEmployerPeriods({ shifts, employer: tesco });
    expect(r.periods).toHaveLength(1);
    expect(r.periods[0].estimate.incomeTax).toBe(55.83);
  });
});

describe("21 to 24: Zero, free vs Zero+, payslip", () => {
  const tesco = employer("Tesco", { taxCode: "SBR" });
  const ross = employer("Ross", { taxCode: "S1257L" });
  const shifts = enrichShifts([shift("Tesco", "2026-10-06", 8, 15), shift("Ross", "2026-10-07", 8, 15)]);

  it("21. Zero gets each employer's own tax settings and estimate, without mixing them", () => {
    const ctx = employerTaxContext(estimateByEmployer({ shifts, employers: [tesco, ross] }));
    expect(ctx).toEqual([
      expect.objectContaining({ employer: "Tesco", taxCode: "SBR", region: "SCOTLAND", payFrequency: "WEEKLY", estimate: expect.objectContaining({ incomeTax: 24, basis: "basic" }) }),
      expect.objectContaining({ employer: "Ross", taxCode: "S1257L", estimate: expect.objectContaining({ incomeTax: 0, basis: "basic" }) }),
    ]);
    expect(JSON.stringify(ctx)).not.toMatch(/"id"|Tesco-2026/);
    expect(ctx[0].periods).toBeUndefined(); // period detail is Zero+
  });

  it("22. a free user gets the basic estimate: tax, NI, loans and take home, labelled as an estimate", () => {
    const r = estimateByEmployer({ shifts, employers: [tesco, ross] }); // no plus
    const t = r.employers[0].totals;
    for (const k of ["gross", "incomeTax", "nationalInsurance", "studentLoan", "postgraduateLoan", "takeHome"]) expect(typeof t[k]).toBe("number");
    expect(r.employers[0].kind).toBe("basic");
    expect(r.label).toBe("Estimated take home");
    expect(ESTIMATE_DISCLAIMER).toBe("Estimate only. Your actual payslip may differ.");
  });

  it("23. Zero+ with payslip figures to date gets the cumulative (payslip based) estimate and period detail", () => {
    const ross1257 = employer("Ross", { taxCode: "S1257L" });
    const sh = enrichShifts([shift("Ross", "2026-10-07", 35, 15)]); // £525 in week 27
    const ytd = { asOf: "2026-10-04", taxablePayToDate: 7000, taxPaidToDate: 100 };
    const plus = estimateEmployerPeriods({ shifts: sh, employer: ross1257, plus: true, ytd });
    // cumulative free pay 27/52 of 12,579 = 6,531.41; taxable 7,525 - 6,531.41 → 993, all starter (limit 2,060) at 19% = 188.67, less 100 paid
    expect(plus.periods[0].estimate.incomeTax).toBe(88.67);
    expect(plus.kind).toBe("payslip_based");
    const free = estimateEmployerPeriods({ shifts: sh, employer: ross1257, plus: false, ytd });
    expect(free.periods[0].estimate.incomeTax).toBe(55.83); // ytd ignored without Zero+
    expect(free.kind).toBe("basic");
    const ctx = employerTaxContext(estimateByEmployer({ shifts: sh, employers: [ross1257], plus: true, ytdByEmployer: { Ross: ytd } }), { plus: true });
    expect(ctx[0].estimate.basis).toBe("payslip_based");
    expect(ctx[0].periods[0]).toMatchObject({ from: "2026-10-05", to: "2026-10-11", taxCode: "S1257L", incomeTax: 88.67, basis: "payslip_based" });
  });

  it("W1/M1 codes stay non cumulative even with Zero+ figures", () => {
    const e = estimatePayPeriod({ gross: 525, payDate: WEEK27, profile: profile({ taxCode: "S1257LW1" }), toDate: { taxablePayToDate: 7000, taxPaidToDate: 100 } });
    expect(e.basis).toBe("non_cumulative");
    expect(e.incomeTax).toBe(55.83);
  });

  it("24. a reviewed payslip can fill the employer's tax fields (nothing stored)", () => {
    const r = taxFieldsFromPayslip({ taxCode: " s1257l ", payPeriod: "Weekly", niCategory: "a", postgraduateLoan: "12.00", taxablePayToDate: "6500", taxPaidToDate: "700", payDate: "2026-09-25", grossPay: 525 });
    expect(r.profilePatch).toEqual({ taxCode: "S1257L", region: "SCOTLAND", payFrequency: "WEEKLY", niCategory: "A", postgraduateLoan: true });
    expect(r.ytd).toEqual({ asOf: "2026-09-25", taxablePayToDate: 6500, taxPaidToDate: 700 });
    expect(taxFieldsFromPayslip({ taxCode: "garbage", payPeriod: "Month 6" }).profilePatch).toEqual({ payFrequency: "MONTHLY" });
    expect(taxFieldsFromPayslip({}).ytd).toBeNull();
  });
});

describe("profile model and region layer", () => {
  it("onboarding defaults: Scotland, weekly; editable", () => {
    expect(newTaxProfileDraft(null)).toMatchObject({ region: "SCOTLAND", payFrequency: "WEEKLY", niCategory: "A", studentLoanPlan: "NONE", postgraduateLoan: false, taxCode: "" });
    const e = employer("Tesco", { taxCode: "1257L", region: "ENGLAND", payFrequency: "MONTHLY" });
    expect(newTaxProfileDraft(e, "2026-10-08")).toMatchObject({ region: "ENGLAND", payFrequency: "MONTHLY", taxCode: "1257L" });
  });

  it("no tax code entered: the region's standard code is assumed and flagged", () => {
    const e = week(525, { taxCode: "" });
    expect(e.taxCodeUsed).toBe("S1257L");
    expect(e.assumedTaxCode).toBe(true);
    expect(e.warnings).toContain("assumed_tax_code");
  });

  it("all four regions are configured; bands come from the rate table, not the engine", () => {
    expect(Object.keys(REGIONS)).toEqual(["SCOTLAND", "ENGLAND", "WALES", "NORTHERN_IRELAND"]);
    const { rates } = ratesForDate("2026-10-08");
    expect(bandWidths(rates, "SCOTLAND").slice(0, 3).map((b) => b.width)).toEqual([3967, 12989, 14136]);
    expect(bandWidths(rates, "ENGLAND")[0].width).toBe(37700);
    expect(week(525, { taxCode: "1257L", region: "NORTHERN_IRELAND" }).warnings).toEqual([]);
    expect(week(525, { taxCode: "C1257L", region: "WALES" })).toMatchObject({ regionUsed: "WALES", incomeTax: 56.6, warnings: [] });
  });

  it("a date in a tax year with no rates yet uses the latest year and says so", () => {
    const e = estimatePayPeriod({ gross: 525, payDate: "2027-04-20", profile: profile() });
    expect(e.taxYear).toBe("2027-28");
    expect(e.ratesYear).toBe("2026-27");
    expect(e.warnings).toContain("rates_year_unknown");
  });

  it("K codes never take more than half the period's pay", () => {
    const e = week(100, { taxCode: "K9999" });
    expect(e.incomeTax).toBe(50);
  });
});

describe("review fixes", () => {
  it("a switch from weekly to monthly inside a week keeps that week weekly", () => {
    let e = employer("Tesco", { taxCode: "S1257L", payFrequency: "WEEKLY" });
    e = setTaxProfile(e, { ...TAX_PROFILE_DEFAULTS, taxCode: "S1257L", payFrequency: "MONTHLY" }, "2026-10-08").employer;
    const r = estimateEmployerPeriods({ shifts: enrichShifts([shift("Tesco", "2026-10-06", 40, 15)]), employer: e }); // £600
    expect(r.periods[0]).toMatchObject({ frequency: "WEEKLY", start: "2026-10-05" });
    expect(r.periods[0].estimate.period.frequency).toBe("WEEKLY");
    expect(r.periods[0].estimate.nationalInsurance).toBe(28.64); // (600 - 242) x 8%
  });

  it("a date range doesn't break payslip figures carried forward from before it", () => {
    const ross = employer("Ross", { taxCode: "S1257L" });
    const sh = enrichShifts([shift("Ross", "2026-09-22", 35, 15), shift("Ross", "2026-09-29", 35, 15), shift("Ross", "2026-10-07", 35, 15)]);
    const ytd = { asOf: "2026-09-20", taxablePayToDate: 6000, taxPaidToDate: 500 };
    const all = estimateByEmployer({ shifts: sh, employers: [ross], plus: true, ytdByEmployer: { Ross: ytd } });
    const ranged = estimateByEmployer({ shifts: sh, employers: [ross], plus: true, ytdByEmployer: { ross: ytd }, from: "2026-10-05" });
    const wk27 = (r) => r.employers[0].periods.find((p) => p.number === 27).estimate.incomeTax;
    expect(ranged.employers[0].periods).toHaveLength(1);
    expect(wk27(ranged)).toBe(wk27(all));
    expect(ranged.employers[0].kind).toBe("payslip_based"); // name matched ignoring case
  });

  it("week 53 stops at 5 April and uses that tax year", () => {
    expect(periodBounds("WEEKLY", "2027-04-05")).toEqual({ start: "2027-04-05", end: "2027-04-05", number: 53 });
    const e = employer("Tesco", { taxCode: "SBR" });
    const r = estimateEmployerPeriods({ shifts: enrichShifts([shift("Tesco", "2027-04-05", 8, 15)]), employer: e });
    expect(r.periods[0].estimate.taxYear).toBe("2026-27");
    expect(r.periods[0].estimate.warnings).not.toContain("rates_year_unknown");
  });
});

