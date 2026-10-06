// UK Income Tax + National Insurance estimator.
// This is an ESTIMATE only. Actual tax depends on your tax code, other
// income sources, pension contributions, student loan plan, and other
// factors this app cannot know about.
//
// Rates come from the per tax year table in lib/tax.js (TAX_YEARS).
// Changed (audit fix 1): rates used to be hard coded here and were out of
// date: Scottish bands were 2024/25 (starter to £14,876, basic to £26,561)
// and student loan thresholds were 2024/25. They now follow the tax year
// being estimated (2026/27: starter to £16,537, basic to £29,526; Plan 1
// £26,900, Plan 2 £29,385, Plan 4 £33,795, Plan 5 £25,000, PG £21,000).
// The calculation method itself is unchanged.

import { TAX_YEARS, DEFAULT_TAX_YEAR } from "../lib/tax.js";

/** Rates for a tax year key ("2026-27"); falls back to the latest known year. */
export function ratesFor(taxYear) {
  const key = TAX_YEARS[taxYear] ? taxYear : DEFAULT_TAX_YEAR;
  return { key, ...TAX_YEARS[key] };
}

// Bands in this estimator's format: cumulative `limit` in total income,
// starting with the 0% personal allowance slice.
function bandsFor(rates, region) {
  const r = rates.regions[region === "scotland" ? "scotland" : "rest_of_uk"];
  return [{ limit: rates.personalAllowance, rate: 0 }, ...r.bands.map((b) => ({ limit: b.to, rate: b.rate }))];
}

function calcIncomeTax(annualIncome, bands, pa) {
  // Swap the 0%-rate personal-allowance threshold for the code-derived one.
  const adjusted = bands.map((b, i) => (i === 0 ? { ...b, limit: pa } : b));
  let tax = 0;
  let prev = 0;
  for (const band of adjusted) {
    if (annualIncome <= prev) break;
    const taxable = Math.min(annualIncome, band.limit) - prev;
    if (taxable > 0) tax += taxable * band.rate;
    prev = band.limit;
  }
  return Math.max(0, tax);
}

// Class 1 (employee) or Class 4 (self employed) NI between the thresholds.
function calcNI(annualIncome, ni, mainRate, upperRate) {
  let total = 0;
  if (annualIncome > ni.primaryThreshold) {
    total += Math.min(annualIncome - ni.primaryThreshold, ni.upperEarningsLimit - ni.primaryThreshold) * mainRate;
    if (annualIncome > ni.upperEarningsLimit) total += (annualIncome - ni.upperEarningsLimit) * upperRate;
  }
  return Math.max(0, total);
}

// Student loan repayment: a % of income above the plan's threshold.
function calcStudentLoan(plans, plan, income) {
  const p = plans[plan];
  if (!p) return 0;
  return Math.max(0, (income - p.threshold) * p.rate);
}

// Personal allowance / special handling from a PAYE tax code.
// Returns { special } for BR/D0/D1/NT, or { pa } (personal allowance in £).
function parseTaxCode(code, standardPA) {
  const c = (code || "").toUpperCase().replace(/\s/g, "");
  if (!c) return { pa: standardPA };
  if (c === "NT") return { special: "NT" };
  if (c === "BR") return { special: "BR" };
  if (c === "D0") return { special: "D0" };
  if (c === "D1") return { special: "D1" };
  if (/^K\d+$/.test(c)) return { pa: -(parseInt(c.slice(1), 10) * 10) }; // K: adds to taxable income
  const m = c.match(/^(\d+)[A-Z]+$/); // e.g. 1257L, 1100M
  if (m) return { pa: parseInt(m[1], 10) * 10 };
  return { pa: standardPA };
}

/**
 * Estimated tax and take home on a year's shift earnings.
 *
 * @param {number} appEarnings  shift earnings for the tax year
 * @param {number} otherIncome  other annual income declared by the user
 * @param {string} region       "rest_of_uk" | "scotland" | "skip"
 * @param {object} opts         { taxCode, employment: "employed"|"self_employed",
 *                                studentLoan: "none"|"plan1"|"plan2"|"plan4"|"plan5"|"postgrad",
 *                                pensionPct: number, taxYear: "2026-27" }
 */
export function estimateTax(appEarnings, otherIncome = 0, region = "rest_of_uk", opts = {}) {
  if (region === "skip") return null; // user hasn't set region yet

  const { taxCode, employment = "employed", studentLoan = "none", pensionPct = 0, taxYear } = opts;
  const rates = ratesFor(taxYear);
  const bands = bandsFor(rates, region);
  const pension = Math.max(0, (parseFloat(pensionPct) || 0) / 100) * appEarnings; // reduces take-home
  const totalIncome = appEarnings + otherIncome;

  // ---- Income Tax (with tax code + pension relief) ----
  const parsed = parseTaxCode(taxCode, rates.personalAllowance);
  let totalIncomeTax;
  if (parsed.special === "NT") {
    totalIncomeTax = 0;
  } else if (parsed.special === "BR") {
    totalIncomeTax = 0.2 * Math.max(0, appEarnings - pension);
  } else if (parsed.special === "D0") {
    totalIncomeTax = 0.4 * Math.max(0, appEarnings - pension);
  } else if (parsed.special === "D1") {
    totalIncomeTax = 0.45 * Math.max(0, appEarnings - pension);
  } else {
    let pa = parsed.pa;
    let taxable = Math.max(0, totalIncome - pension);
    if (pa < 0) { taxable += -pa; pa = 0; } // K code adds to taxable income
    // Personal allowance tapers away above £100k
    if (pa > 0 && totalIncome > rates.taperFrom) pa = Math.max(0, pa - Math.floor((totalIncome - rates.taperFrom) / 2));
    totalIncomeTax = calcIncomeTax(taxable, bands, pa);
  }

  // ---- National Insurance ----
  const totalNI = employment === "self_employed"
    ? calcNI(totalIncome, rates.ni, rates.class4.mainRate, rates.class4.upperRate)
    : calcNI(totalIncome, rates.ni, rates.ni.mainRate, rates.ni.upperRate);

  // ---- Student loan ----
  const totalStudentLoan = calcStudentLoan(rates.studentLoans, studentLoan, totalIncome);

  // Attribute deductions to this app's share of total income (special codes are already on app earnings)
  const proportion = totalIncome > 0 ? appEarnings / totalIncome : 1;
  const attributedIncomeTax = parsed.special && parsed.special !== "NT" ? totalIncomeTax : totalIncomeTax * proportion;
  const attributedNI = totalNI * proportion;
  const attributedStudentLoan = totalStudentLoan * proportion;

  const totalDeductions = attributedIncomeTax + attributedNI + attributedStudentLoan;
  const takeHome = appEarnings - totalDeductions - pension;
  const effectiveRate = appEarnings > 0 ? totalDeductions / appEarnings : 0;

  return {
    grossEarnings: appEarnings,
    estimatedIncomeTax: attributedIncomeTax,
    estimatedNI: attributedNI,
    estimatedStudentLoan: attributedStudentLoan,
    estimatedPension: pension,
    totalDeductions,
    estimatedTakeHome: takeHome,
    effectiveRate,
    region,
    ratesYear: rates.key,
    // Marginal rate (what the next pound earned will cost)
    marginalIncomeTaxRate: getMarginalRate(totalIncome, bands),
    marginalNIRate: getMarginalNIRate(totalIncome, rates.ni),
  };
}

function getMarginalRate(income, bands) {
  for (let i = 0; i < bands.length; i++) {
    if (income < bands[i].limit) return bands[i].rate;
  }
  return bands[bands.length - 1].rate;
}

function getMarginalNIRate(income, ni) {
  if (income < ni.primaryThreshold) return 0;
  if (income <= ni.upperEarningsLimit) return ni.mainRate;
  return ni.upperRate;
}
