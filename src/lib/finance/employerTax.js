// Employer tax profiles and per employer pay estimates (ZC 160).
//
// Where it lives: each employer in profiles.settings.employers (already
// covered by the profiles row level security) gets an optional `tax` object.
// No new table and no migration. Employers without it work exactly as before.
//
//   employer = { name, rate, tax?: { versions: [TaxProfileVersion] } }
//   TaxProfileVersion = {
//     effectiveFrom: "YYYY-MM-DD" | null,   // null = from the start
//     taxCode: "S1257L" | "",               // "" = not entered (standard code assumed)
//     region: "SCOTLAND" | "ENGLAND" | "WALES" | "NORTHERN_IRELAND",
//     payFrequency: "WEEKLY" | "FORTNIGHTLY" | "FOUR_WEEKLY" | "MONTHLY" | "ANNUAL",
//     niCategory: "A" ...,
//     studentLoanPlan: "NONE" | "PLAN_1" | "PLAN_2" | "PLAN_4" | "PLAN_5",
//     postgraduateLoan: boolean,
//   }
//
// History: changing an employer's tax settings adds a version from a date
// instead of overwriting, so a shift is always estimated with the settings
// that were in effect for its pay period (resolved at the period's last day).
// Nothing is copied onto shifts and old estimates don't change.
//
// The shift chain is: shift → employer (by name) → tax profile on that date →
// pay period → estimatePayPeriod (paye.js). One employer's settings are never
// applied to another employer's shifts.

import { normaliseTaxCode, parseTaxCode } from "./taxCode.js";
import { normaliseRegionId, REGIONS } from "./taxRegions.js";
import { PAY_FREQUENCIES, STUDENT_LOAN_PLANS, estimatePayPeriod, periodBounds } from "./paye.js";
import { TAX_YEARS, DEFAULT_TAX_YEAR } from "../tax.js";

/** Onboarding defaults when tax settings are first opened. Always editable. */
export const TAX_PROFILE_DEFAULTS = Object.freeze({
  taxCode: "",
  region: "SCOTLAND",
  payFrequency: "WEEKLY",
  niCategory: "A",
  studentLoanPlan: "NONE",
  postgraduateLoan: false,
});

export const ESTIMATE_LABEL = "Estimated take home";
export const ESTIMATE_DISCLAIMER = "Estimate only. Your actual payslip may differ.";
export const PAYSLIP_ESTIMATE_LABEL = "Payslip based estimate";

const NI_CATEGORIES = Object.keys(TAX_YEARS[DEFAULT_TAX_YEAR].ni.categories);

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** The draft shown when tax settings are first opened: current settings, else the defaults. */
export function newTaxProfileDraft(employer, onDate) {
  const current = employer ? taxProfileOn(employer, onDate) : null;
  return { ...TAX_PROFILE_DEFAULTS, ...(current || {}) };
}

function normalisePlan(v) {
  const s = String(v ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!s || s === "NONE" || s === "NO") return "NONE";
  const m = s.match(/^(?:PLAN_?)?([1245])$/);
  return m ? `PLAN_${m[1]}` : s;
}

/** Tidy user input into a profile version (does not validate). */
export function normaliseTaxProfile(input = {}) {
  return {
    effectiveFrom: input.effectiveFrom || null,
    taxCode: normaliseTaxCode(input.taxCode),
    region: normaliseRegionId(input.region) || String(input.region ?? "").trim().toUpperCase(),
    payFrequency: String(input.payFrequency ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_"),
    niCategory: String(input.niCategory ?? "A").trim().toUpperCase() || "A",
    studentLoanPlan: normalisePlan(input.studentLoanPlan),
    postgraduateLoan: input.postgraduateLoan === true || input.postgraduateLoan === "true" || input.postgraduateLoan === "yes",
  };
}

/**
 * Field errors for a normalised profile ({} when valid).
 * requireTaxCode: the settings form needs the code from the payslip; we never invent one.
 */
export function validateTaxProfile(p, { requireTaxCode = false } = {}) {
  const errors = {};
  if (requireTaxCode && !p.taxCode) errors.taxCode = "required";
  else if (p.taxCode && !parseTaxCode(p.taxCode).valid) errors.taxCode = "invalid";
  if (!REGIONS[p.region]) errors.region = "invalid";
  if (!PAY_FREQUENCIES[p.payFrequency]) errors.payFrequency = "invalid";
  if (!NI_CATEGORIES.includes(p.niCategory)) errors.niCategory = "invalid";
  if (!STUDENT_LOAN_PLANS.includes(p.studentLoanPlan)) errors.studentLoanPlan = "invalid";
  if (p.effectiveFrom && !/^\d{4}-\d{2}-\d{2}$/.test(p.effectiveFrom)) errors.effectiveFrom = "invalid";
  return errors;
}

/** Versions oldest first ("from the start" before any dated one). */
function sortedVersions(employer) {
  const v = Array.isArray(employer?.tax?.versions) ? employer.tax.versions.filter(Boolean) : [];
  return [...v].sort((a, b) => (a.effectiveFrom || "") < (b.effectiveFrom || "") ? -1 : (a.effectiveFrom || "") > (b.effectiveFrom || "") ? 1 : 0);
}

export function hasTaxProfile(employer) {
  return sortedVersions(employer).length > 0;
}

/** The tax settings in effect for this employer on a date, or null. */
export function taxProfileOn(employer, isoDate) {
  let found = null;
  for (const v of sortedVersions(employer)) {
    if (!v.effectiveFrom || (isoDate && v.effectiveFrom <= isoDate)) found = v;
  }
  return found;
}

/**
 * A copy of the employer with new tax settings from `effectiveFrom` (null =
 * from the start). A version with the same date is replaced; others are kept.
 * @returns {{ employer, errors }} employer unchanged when there are errors
 */
export function setTaxProfile(employer, input, effectiveFrom = null, { requireTaxCode = false } = {}) {
  const version = normaliseTaxProfile({ ...input, effectiveFrom });
  const errors = validateTaxProfile(version, { requireTaxCode });
  if (Object.keys(errors).length) return { employer, errors };
  const others = sortedVersions(employer).filter((v) => (v.effectiveFrom || null) !== version.effectiveFrom);
  const versions = [...others, version].sort((a, b) => ((a.effectiveFrom || "") < (b.effectiveFrom || "") ? -1 : 1));
  return { employer: { ...employer, tax: { ...(employer.tax || {}), versions } }, errors: {} };
}

/**
 * Save tax settings for one employer in the saved employers list, by name.
 * An employer only known from shifts is added (with its rate) so it can hold
 * settings. Other employers are returned untouched (same objects).
 * @returns {{ employers, errors }}
 */
export function saveEmployerTaxSettings(employers, employer, input, effectiveFrom) {
  const list = Array.isArray(employers) ? employers : [];
  const i = list.findIndex((e) => sameName(e.name, employer.name));
  const current = i >= 0 ? list[i] : { name: String(employer.name).trim(), rate: employer.rate ?? null };
  const r = setTaxProfile(current, input, effectiveFrom || null, { requireTaxCode: true });
  if (Object.keys(r.errors).length) return { employers: list, errors: r.errors };
  const next = i >= 0 ? list.map((e, j) => (j === i ? r.employer : e)) : [...list, r.employer];
  return { employers: next, errors: {} };
}

/** All versions, oldest first, for showing the history. */
export function taxProfileHistory(employer) {
  return sortedVersions(employer);
}

// ---- Estimates from shifts ----------------------------------------------------

const ZERO = { gross: 0, incomeTax: 0, nationalInsurance: 0, studentLoan: 0, postgraduateLoan: 0, totalDeductions: 0, takeHome: 0 };
const addTotals = (a, b) => Object.fromEntries(Object.keys(ZERO).map((k) => [k, round2(a[k] + (b[k] || 0))]));

/**
 * Pay period estimates for one employer's shifts.
 * Shifts are grouped into pay periods by their (start) date, using the pay
 * frequency in effect on that date; an overnight shift counts in the period
 * it starts in. Each period uses the settings in effect on its last day.
 *
 * Zero+ (`plus` with `ytd`): periods after the payslip's pay date are worked
 * out cumulatively from its taxable pay and tax to date, each period adding
 * to the running totals. Without it, every period is the free basic estimate.
 *
 * @param {object} args
 * @param {Array}  args.shifts    enriched shifts (lib/finance/shifts.js), any employer
 * @param {object} args.employer
 * @param {boolean} [args.plus]   server verified Zero+ (the caller checks; never a client setting)
 * @param {object} [args.ytd]     { asOf, taxablePayToDate, taxPaidToDate } from a payslip
 */
export function estimateEmployerPeriods({ shifts, employer, plus = false, ytd = null }) {
  const own = shifts.filter((s) => sameName(s.employer, employer.name) && s.date);
  const groups = new Map();
  const untaxed = [];
  for (const s of own) {
    const atShift = taxProfileOn(employer, s.date);
    if (!atShift || !PAY_FREQUENCIES[atShift.payFrequency]) { untaxed.push(s); continue; }
    const b = periodBounds(atShift.payFrequency, s.date);
    const key = `${atShift.payFrequency}:${b.start}`;
    if (!groups.has(key)) groups.set(key, { ...b, frequency: atShift.payFrequency, firstDate: s.date, shifts: [] });
    groups.get(key).shifts.push(s);
  }

  const useYtd = plus && ytd && ytd.asOf && Number.isFinite(Number(ytd.taxablePayToDate)) && Number.isFinite(Number(ytd.taxPaidToDate));
  let running = useYtd ? { taxable: Number(ytd.taxablePayToDate), tax: Number(ytd.taxPaidToDate) } : null;

  const periods = [...groups.values()].sort((a, b) => (a.start < b.start ? -1 : 1)).map((g) => {
    // Settings on the period's last day, unless they switched pay frequency
    // inside the period: then the settings the period was grouped by.
    const atEnd = taxProfileOn(employer, g.end);
    const profile = atEnd && atEnd.payFrequency === g.frequency ? atEnd : taxProfileOn(employer, g.firstDate);
    const gross = round2(g.shifts.reduce((n, s) => n + (s.earnings || 0), 0));
    // Payslip figures only carry forward within the same tax year.
    const cumulative = !!running && g.end > ytd.asOf && sameTaxYear(g.end, ytd.asOf);
    const est = estimatePayPeriod({ gross, payDate: g.end, profile, toDate: cumulative ? { taxablePayToDate: running.taxable, taxPaidToDate: running.tax } : null });
    if (cumulative && !est.error) { running = { taxable: round2(running.taxable + est.gross), tax: round2(running.tax + est.incomeTax) }; }
    return { start: g.start, end: g.end, number: g.number, frequency: g.frequency, shiftCount: g.shifts.length, shiftDates: g.shifts.map((s) => s.date), profile, estimate: est };
  });

  const ok = periods.filter((p) => !p.estimate.error);
  const totals = ok.reduce((t, p) => addTotals(t, p.estimate), ZERO);
  return {
    name: employer.name,
    hasTaxProfile: hasTaxProfile(employer),
    periods,
    totals,
    errors: periods.filter((p) => p.estimate.error).map((p) => ({ start: p.start, error: p.estimate.error })),
    untaxedShifts: untaxed,
    grossWithoutTaxProfile: round2(untaxed.reduce((n, s) => n + (s.earnings || 0), 0)),
    kind: ok.some((p) => p.estimate.kind === "payslip_based") ? "payslip_based" : "basic",
  };
}

function sameTaxYear(a, b) {
  const ty = (d) => (d.slice(5) >= "04-06" ? Number(d.slice(0, 4)) : Number(d.slice(0, 4)) - 1);
  return ty(a) === ty(b);
}

/**
 * Per employer estimates and a combined view for shifts between `from` and
 * `to` (inclusive, optional). Employers with no tax settings are listed with
 * their gross and no tax figures; the combined total says what it covers.
 *
 * @param {object} args
 * @param {Array} args.shifts     enriched shifts
 * @param {Array} args.employers  profile.settings.employers
 * @param {string} [args.from]
 * @param {string} [args.to]
 * @param {boolean} [args.plus]
 * @param {object} [args.ytdByEmployer]  { [employerName]: ytd }
 */
export function estimateByEmployer({ shifts, employers = [], from, to, plus = false, ytdByEmployer = {} }) {
  const within = (d) => !!d && (!from || d >= from) && (!to || d <= to);
  const inRange = shifts.filter((s) => within(s.date));
  const ytdFor = (name) => Object.entries(ytdByEmployer).find(([k]) => sameName(k, name))?.[1] || null;
  const list = employers.map((e) => {
    // Periods are worked out on all shifts (so payslip figures carry forward
    // through periods before `from`), then limited to periods with a shift in range.
    const all = estimateEmployerPeriods({ shifts, employer: e, plus, ytd: ytdFor(e.name) });
    const periods = all.periods.filter((p) => p.shiftDates.some(within));
    const ok = periods.filter((p) => !p.estimate.error);
    const untaxed = all.untaxedShifts.filter((s) => within(s.date));
    const totals = ok.reduce((t, p) => addTotals(t, p.estimate), ZERO);
    const gross = round2(inRange.filter((s) => sameName(s.employer, e.name)).reduce((n, s) => n + (s.earnings || 0), 0));
    return {
      ...all,
      periods,
      totals,
      errors: periods.filter((p) => p.estimate.error).map((p) => ({ start: p.start, error: p.estimate.error })),
      untaxedShifts: untaxed,
      grossWithoutTaxProfile: round2(untaxed.reduce((n, s) => n + (s.earnings || 0), 0)),
      kind: ok.some((p) => p.estimate.kind === "payslip_based") ? "payslip_based" : "basic",
      gross,
    };
  });
  const known = new Set(employers.map((e) => String(e.name).trim().toLowerCase()));
  const other = inRange.filter((s) => !s.employer || !known.has(String(s.employer).trim().toLowerCase()));
  const estimated = list.filter((e) => e.periods.some((p) => !p.estimate.error));
  const combined = estimated.reduce((t, e) => addTotals(t, e.totals), ZERO);
  return {
    employers: list,
    combined: {
      ...combined,
      employerCount: estimated.length,
      grossNotEstimated: round2(list.reduce((n, e) => n + e.grossWithoutTaxProfile, 0) + other.reduce((n, s) => n + (s.earnings || 0), 0)),
    },
    label: ESTIMATE_LABEL,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}

// ---- Zero (AI) context ------------------------------------------------------

/**
 * What Zero is told about each employer's tax, so it can explain why one
 * employer's take home differs from another's. Names, settings and totals
 * only: no ids, no shift rows. `plus` adds the period by period figures.
 */
export function employerTaxContext(result, { plus = false } = {}) {
  return result.employers.map((e) => {
    const latest = e.periods.length ? e.periods[e.periods.length - 1].profile : null;
    const base = {
      employer: e.name,
      hasTaxSettings: e.hasTaxProfile,
      taxCode: latest?.taxCode || null,
      taxCodeAssumed: !!latest && !latest.taxCode,
      region: latest?.region || null,
      payFrequency: latest?.payFrequency || null,
      niCategory: latest?.niCategory || null,
      studentLoanPlan: latest && latest.studentLoanPlan !== "NONE" ? latest.studentLoanPlan : null,
      postgraduateLoan: latest ? !!latest.postgraduateLoan : null,
      estimate: e.hasTaxProfile ? { ...e.totals, basis: e.kind } : { gross: e.gross, basis: "no_tax_settings" },
    };
    if (!plus) return base;
    return {
      ...base,
      periods: e.periods.map((p) => ({
        from: p.start, to: p.end, taxCode: p.profile?.taxCode || null,
        gross: p.estimate.gross ?? null, incomeTax: p.estimate.incomeTax ?? null, nationalInsurance: p.estimate.nationalInsurance ?? null,
        takeHome: p.estimate.takeHome ?? null, basis: p.estimate.kind ?? null, error: p.estimate.error ?? null,
      })),
    };
  });
}

// ---- Payslip fields ---------------------------------------------------------

function frequencyFromPayPeriod(text) {
  const t = String(text || "").toLowerCase();
  if (!t) return null;
  if (/four|4\s*-?\s*week|4wk|lunar/.test(t)) return "FOUR_WEEKLY";
  if (/fortnight|2\s*-?\s*week|bi-?weekly/.test(t)) return "FORTNIGHTLY";
  if (/week|\bwk\b|^w\d/.test(t)) return "WEEKLY";
  if (/month|\bmth\b|^m\d/.test(t)) return "MONTHLY";
  if (/annual|year/.test(t)) return "ANNUAL";
  return null;
}

/**
 * Tax settings a reviewed payslip can fill in, for the user to confirm.
 * Nothing is stored here. Unusable values are left out, never guessed.
 * @param {object} f  reviewed payslip fields (lib/payslipUpload.js shape, plus
 *                    optional niCategory, postgraduateLoan, taxablePayToDate,
 *                    taxPaidToDate, payDate)
 * @returns {{ profilePatch: object, ytd: object|null }}
 */
export function taxFieldsFromPayslip(f = {}) {
  const profilePatch = {};
  const code = normaliseTaxCode(f.taxCode);
  if (code && parseTaxCode(code).valid) {
    profilePatch.taxCode = code;
    const region = parseTaxCode(code).region;
    if (region) profilePatch.region = region;
  }
  const freq = frequencyFromPayPeriod(f.payPeriod);
  if (freq) profilePatch.payFrequency = freq;
  const ni = String(f.niCategory || "").trim().toUpperCase();
  if (NI_CATEGORIES.includes(ni)) profilePatch.niCategory = ni;
  const pg = Number(f.postgraduateLoan);
  if (Number.isFinite(pg) && pg > 0) profilePatch.postgraduateLoan = true;
  const num = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
  const tp = num(f.taxablePayToDate), tx = num(f.taxPaidToDate);
  const ytd = f.payDate && Number.isFinite(tp) && Number.isFinite(tx) && tp >= 0 && tx >= 0 ? { asOf: f.payDate, taxablePayToDate: tp, taxPaidToDate: tx } : null;
  return { profilePatch, ytd };
}
