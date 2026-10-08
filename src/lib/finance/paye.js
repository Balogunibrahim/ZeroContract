// Pay period PAYE estimator (ZC 160): income tax, National Insurance,
// student loan and postgraduate loan for ONE pay period of ONE employer.
//
// This sits beside the annual estimator (utils/taxUtils.js estimateTax),
// which is unchanged. It follows how payroll works out a payslip, using the
// same rate table (lib/tax.js TAX_YEARS) through taxRegions.js:
//
//   Income tax  The tax code's allowance and the band limits are spread over
//               the pay periods of the year (period n of 52, 26, 13, 12 or 1).
//               Free pay is rounded up to the penny, taxable pay down to the
//               pound, band limits up to the pound, tax down to the penny.
//               Basis:
//                 non cumulative  each period on its own (week 1 / month 1).
//                                 Used for the free estimate, and always for
//                                 W1, M1 and X codes.
//                 cumulative      uses taxable pay and tax to date from the
//                                 user's payslip (Zero+ "payslip based
//                                 estimate"), like payroll does.
//               K codes: tax in a period is capped at 50% of that period's pay.
//   NI          Class 1 employee NI on this period's pay, by category letter,
//               between the period primary threshold and upper earnings limit
//               (weekly figure, x 2 fortnightly, x 4 four weekly; monthly).
//               Rounded to the penny, half a penny rounds down.
//   Loans       9% (plans 1, 2, 4, 5) and 6% (postgraduate) of pay above the
//               period threshold, rounded down to the pound. A plan and the
//               postgraduate loan can both apply.
//
// Estimates only: real payroll can differ (pension schemes, salary sacrifice,
// benefits, week 53, mid year code changes, other deductions).

import { parseTaxCode, standardTaxCode } from "./taxCode.js";
import { REGIONS, ratesForDate, bandWidths, bandRate } from "./taxRegions.js";
import { taxYearFor, daysBetween } from "./dates.js";

export const PAY_FREQUENCIES = {
  WEEKLY: { id: "WEEKLY", label: "Weekly", periods: 52, days: 7 },
  FORTNIGHTLY: { id: "FORTNIGHTLY", label: "Fortnightly", periods: 26, days: 14 },
  FOUR_WEEKLY: { id: "FOUR_WEEKLY", label: "Every 4 weeks", periods: 13, days: 28 },
  MONTHLY: { id: "MONTHLY", label: "Monthly", periods: 12 },
  ANNUAL: { id: "ANNUAL", label: "Yearly", periods: 1 },
};

export const STUDENT_LOAN_PLANS = ["NONE", "PLAN_1", "PLAN_2", "PLAN_4", "PLAN_5"];
const PLAN_KEY = { PLAN_1: "plan1", PLAN_2: "plan2", PLAN_4: "plan4", PLAN_5: "plan5" };

// ---- Money in pence ------------------------------------------------------
const toPence = (pounds) => Math.round((Number(pounds) || 0) * 100);
const fromPence = (p) => p / 100;
const ceilPenny = (pence) => Math.ceil(pence - 1e-9);
const floorPenny = (pence) => Math.floor(pence + 1e-9);
const floorPound = (pence) => Math.floor((pence + 1e-9) / 100) * 100;
const ceilPound = (pounds) => Math.ceil(pounds - 1e-9) * 100;
/** Nearest penny, exactly half a penny rounds down (HMRC NI rule). */
const niRound = (pence) => {
  const f = Math.floor(pence);
  return pence - f > 0.5 + 1e-9 ? f + 1 : f;
};

// ---- Periods -------------------------------------------------------------

/** Which pay period of the tax year a date falls in (1 based). Week 53 etc. can occur. */
export function periodNumber(frequency, isoDate) {
  const f = PAY_FREQUENCIES[frequency];
  if (!f) throw new Error(`Unknown pay frequency ${frequency}`);
  const ty = taxYearFor(isoDate);
  if (f.id === "ANNUAL") return 1;
  if (f.id === "MONTHLY") {
    const [y, m, d] = isoDate.split("-").map(Number);
    const startYear = Number(ty.start.slice(0, 4));
    const monthsFromApril = (y - startYear) * 12 + (m - 4);
    return (d >= 6 ? monthsFromApril : monthsFromApril - 1) + 1;
  }
  return Math.floor(daysBetween(ty.start, isoDate) / f.days) + 1;
}

/** First and last date of the pay period containing a date. */
export function periodBounds(frequency, isoDate) {
  const f = PAY_FREQUENCIES[frequency];
  const ty = taxYearFor(isoDate);
  const n = periodNumber(frequency, isoDate);
  if (f.id === "ANNUAL") return { start: ty.start, end: ty.end, number: 1 };
  if (f.id === "MONTHLY") {
    const startYear = Number(ty.start.slice(0, 4));
    const s = new Date(Date.UTC(startYear, 3 + (n - 1), 6));
    const e = new Date(Date.UTC(startYear, 3 + n, 5));
    return { start: iso(s), end: iso(e), number: n };
  }
  const [y, m, d] = ty.start.split("-").map(Number);
  const s = new Date(Date.UTC(y, m - 1, d + (n - 1) * f.days));
  const e = new Date(Date.UTC(y, m - 1, d + n * f.days - 1));
  // Week 53 (fortnight 27, four week 14) stops at 5 April, the end of the tax year.
  const end = iso(e) > ty.end ? ty.end : iso(e);
  return { start: iso(s), end, number: n };
}
const iso = (dt) => dt.toISOString().slice(0, 10);

// ---- Income tax ------------------------------------------------------------

function taxOnTaxable(taxablePence, widths, n, periods) {
  let remaining = taxablePence;
  let tax = 0;
  for (const b of widths) {
    if (remaining <= 0) break;
    const limit = Number.isFinite(b.width) ? ceilPound((b.width * n) / periods) : Infinity;
    const slice = Math.min(remaining, limit);
    tax += slice * b.rate;
    remaining -= slice;
  }
  return floorPenny(tax);
}

/**
 * Income tax for one period. `parsed` is a valid parseTaxCode result and
 * `regionId` the region whose rates apply.
 * @returns {{ pence, basis, taxablePence, freePayPence }}
 */
function incomeTaxPence({ grossPence, parsed, regionId, rates, periods, n, toDate }) {
  const cumulative = !!toDate && !parsed.emergency && n <= periods;
  const k = cumulative ? n : 1;
  const prevTaxable = cumulative ? toPence(toDate.taxablePayToDate) : 0;
  const prevTax = cumulative ? toPence(toDate.taxPaidToDate) : 0;
  const payPence = prevTaxable + grossPence;
  const basis = cumulative ? "cumulative" : "non_cumulative";

  if (parsed.kind === "NT") return { pence: 0, basis, taxablePence: 0, freePayPence: 0 };

  if (parsed.kind === "BR" || parsed.kind === "D") {
    const name = parsed.kind === "BR" ? REGIONS[regionId].basic : REGIONS[regionId].dCodes[parsed.dBand];
    const rate = bandRate(rates, regionId, name);
    const taxable = floorPound(payPence);
    const due = floorPenny(taxable * rate);
    return { pence: due - prevTax, basis, taxablePence: taxable, freePayPence: 0 };
  }

  const adj = parsed.allowanceNumber > 0 ? ceilPenny(((parsed.allowanceNumber * 10 + 9) * 100 * k) / periods) : 0;
  const freePay = parsed.kind === "k" ? -adj : adj;
  const taxable = Math.max(0, floorPound(payPence - freePay));
  const due = taxOnTaxable(taxable, bandWidths(rates, regionId), k, periods);
  let pence = due - prevTax;
  if (parsed.kind === "k") pence = Math.min(pence, Math.floor(grossPence * 0.5)); // regulatory limit
  return { pence, basis, taxablePence: taxable, freePayPence: freePay };
}

// ---- National Insurance ----------------------------------------------------

// HMRC publishes NI and loan thresholds per week and per month; fortnightly
// and four weekly ones are the weekly figure x 2 and x 4 (so £484, £968).
function weeksIn(freq) {
  return freq.days ? freq.days / 7 : null;
}

/** Employee Class 1 NI for one period's pay. Throws on an unknown category. */
function niPence(grossPence, category, rates, freq) {
  const cat = rates.ni.categories?.[category];
  if (!cat) throw Object.assign(new Error(`Unknown NI category ${category}`), { code: "unknown_ni_category" });
  const w = weeksIn(freq);
  const per = (annual) => (w ? Math.round(annual / 52) * w : Math.round(annual / freq.periods)) * 100;
  const pt = per(rates.ni.primaryThreshold);
  const uel = per(rates.ni.upperEarningsLimit);
  if (grossPence <= pt) return 0;
  const main = (Math.min(grossPence, uel) - pt) * cat.main;
  const upper = Math.max(0, grossPence - uel) * cat.upper;
  return niRound(main + upper);
}

// ---- Student and postgraduate loans ----------------------------------------

function loanPence(grossPence, plan, freq) {
  if (!plan) return 0;
  const w = weeksIn(freq);
  const threshold = w ? floorPenny((plan.threshold * 100) / 52) * w : floorPenny((plan.threshold * 100) / freq.periods);
  if (grossPence <= threshold) return 0;
  return floorPound((grossPence - threshold) * plan.rate);
}

// ---- One pay period ----------------------------------------------------------

/**
 * Estimate deductions for one pay period of one employer.
 *
 * @param {object} args
 * @param {number} args.gross     gross pay for the period, in pounds
 * @param {string} args.payDate   ISO date of the period (decides tax year and period number)
 * @param {object} args.profile   normalised employer tax profile (employerTax.js)
 *   { taxCode, region, payFrequency, niCategory, studentLoanPlan, postgraduateLoan }
 * @param {object} [args.toDate]  Zero+ only: { taxablePayToDate, taxPaidToDate } BEFORE this period
 * @returns {object} figures in pounds, or { error } when the profile can't be used
 */
export function estimatePayPeriod({ gross, payDate, profile, toDate = null }) {
  const freq = PAY_FREQUENCIES[profile?.payFrequency];
  if (!freq) return { error: "pay_frequency_missing" };
  const { rates, ratesYear, ratesKnown, taxYear } = ratesForDate(payDate);
  const warnings = [];
  if (!ratesKnown) warnings.push("rates_year_unknown");

  const profileRegion = REGIONS[profile.region] ? profile.region : null;
  let codeText = profile.taxCode;
  let assumedTaxCode = false;
  if (!codeText) {
    codeText = standardTaxCode(profileRegion || "ENGLAND", rates.personalAllowance);
    assumedTaxCode = true;
    warnings.push("assumed_tax_code");
  }
  const parsed = parseTaxCode(codeText);
  if (!parsed.valid) return { error: "invalid_tax_code", taxCode: parsed.code };

  // The code decides the rates, as it does for payroll: S Scotland, C Wales,
  // no prefix England/NI rates. A profile region that disagrees is flagged.
  const regionUsed = parsed.region || (profileRegion === "NORTHERN_IRELAND" ? "NORTHERN_IRELAND" : "ENGLAND");
  const ratesFamily = (r) => (r ? REGIONS[r].prefix : null);
  // NT has no regional form, so it can't disagree with the region.
  if (profileRegion && parsed.kind !== "NT" && ratesFamily(profileRegion) !== ratesFamily(regionUsed)) warnings.push("code_region_mismatch");

  const periods = freq.periods;
  const n = periodNumber(freq.id, payDate);
  const grossPence = Math.max(0, toPence(gross));
  const useToDate = toDate && Number.isFinite(Number(toDate.taxablePayToDate)) && Number.isFinite(Number(toDate.taxPaidToDate)) ? toDate : null;
  if (useToDate && n > periods) warnings.push("extra_period_non_cumulative");

  const tax = incomeTaxPence({ grossPence, parsed, regionId: regionUsed, rates, periods, n, toDate: useToDate });
  let ni;
  try {
    ni = niPence(grossPence, profile.niCategory || "A", rates, freq);
  } catch {
    return { error: "invalid_ni_category", niCategory: profile.niCategory };
  }
  const planKey = PLAN_KEY[profile.studentLoanPlan];
  const sl = loanPence(grossPence, planKey ? rates.studentLoans[planKey] : null, freq);
  const pg = profile.postgraduateLoan ? loanPence(grossPence, rates.studentLoans.postgrad, freq) : 0;

  const deductions = tax.pence + ni + sl + pg;
  return {
    gross: fromPence(grossPence),
    incomeTax: fromPence(tax.pence),
    nationalInsurance: fromPence(ni),
    studentLoan: fromPence(sl),
    postgraduateLoan: fromPence(pg),
    totalDeductions: fromPence(deductions),
    takeHome: fromPence(grossPence - deductions),
    basis: tax.basis,
    kind: tax.basis === "cumulative" ? "payslip_based" : "basic",
    taxablePay: fromPence(tax.taxablePence),
    taxCodeUsed: parsed.code,
    assumedTaxCode,
    regionUsed,
    niCategory: profile.niCategory || "A",
    period: { frequency: freq.id, number: n, of: periods },
    taxYear: taxYear.key,
    ratesYear,
    warnings,
  };
}
