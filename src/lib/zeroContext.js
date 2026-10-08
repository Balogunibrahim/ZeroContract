// Zero context engine (ZC 091). Builds the small, typed summary Zero is
// given instead of the user's whole database. Every figure comes from the
// finance engine, so Zero sees exactly what the screens show.
//
// Deliberately left out: shift notes (free text that can contain anything,
// including instructions), work and home addresses, email, other income
// amounts, billing details and ids.
import { summariseShifts, employerRates } from "./finance/shifts";
import { weekSummary, unpaidSummary } from "./finance/home";
import { monthRange, moneySummary, shiftsInPeriod } from "./finance/money";
import { shiftStatus } from "./finance/work";
import { employerTaxContext } from "./finance/employerTax";

export const ZERO_CONTEXT_VERSION = 1;
const LIMITS = { upcoming: 5, recent: 5, employers: 4 };
const s10 = (v) => (v ? String(v).slice(0, 10) : null);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const REGION = { rest_of_uk: "England, Wales and Northern Ireland", scotland: "Scotland" };

/**
 * @typedef {{ date: string, start: string|null, end: string|null, employer: string|null,
 *   hours: number, rate: number, gross: number, travel: number, payday: string|null, status: string }} ZeroShift
 * @typedef {{ result: string, period: string, recordedGross: number, payslipGross: number|null,
 *   grossDifference: number|null, hoursDifference: number|null, checkedOn: string }} ZeroPayslipIssue
 * @typedef {{
 *   version: number, today: string,
 *   profile: { firstName: string|null, taxRegion: string|null, taxCode: string|null, studentLoan: string|null,
 *     pensionPercent: number|null, hasOtherIncome: boolean, weekStart: "Mon"|"Sun", currency: "GBP" },
 *   upcomingShifts: ZeroShift[], recentShifts: ZeroShift[],
 *   earningsSummary: {
 *     thisWeek: { earned: number, hoursWorked: number, scheduled: number, scheduledShifts: number },
 *     thisMonth: { earned: number, expected: number, unpaid: number, paid: number, hoursWorked: number, realHourlyRate: number|null },
 *     allTime: { earned: number, upcoming: number, shifts: number },
 *     taxYear: null | { year: string, from: string, to: string, gross: number, estimatedIncomeTax: number,
 *       estimatedNationalInsurance: number, estimatedTakeHome: number, effectiveRatePercent: number, shifts: number, isEstimate: true }
 *   },
 *   unpaidMoney: { total: number, shifts: number, overdueTotal: number, overdueShifts: number, oldestDate: string|null,
 *     byEmployer: { employer: string, amount: number, shifts: number }[], nextPayday: string|null },
 *   travelSummary: { thisMonth: number, shareOfEarnedPercent: number|null, employers: { employer: string, realHourlyRate: number, shifts: number }[] },
 *   payslipIssues: ZeroPayslipIssue[],
 *   employerTax: { employer: string, hasTaxSettings: boolean, taxCode: string|null, region: string|null,
 *     payFrequency: string|null, niCategory: string|null, studentLoanPlan: string|null, postgraduateLoan: boolean|null,
 *     estimate: { gross: number, incomeTax: number|null, nationalInsurance: number|null, studentLoan: number|null,
 *       postgraduateLoan: number|null, takeHome: number|null, basis: string } }[]
 * }} ZeroContext
 */

function shiftFor(s, today) {
  return {
    date: s.date,
    start: s.start || null,
    end: s.end || null,
    employer: s.employer || null,
    hours: round2(s.hours),
    rate: round2(s.rate),
    gross: round2(s.earnings),
    travel: round2(s.travelCost),
    payday: s.payday || null,
    status: shiftStatus(s, today),
  };
}

/**
 * @param {object} args
 * @param {Array} args.shifts        enriched shifts
 * @param {object} [args.profile]
 * @param {object|null} [args.taxEstimate]  taxEstimateForShifts result
 * @param {object|null} [args.employerTax]  estimateByEmployer result for this tax year (ZC 160)
 * @param {string} args.today
 * @param {object|null} [args.lastPayslipCheck]  { check, periodLabel, checkedOn } from this session
 * @returns {ZeroContext}
 */
export function buildZeroContext({ shifts = [], profile = null, taxEstimate = null, employerTax = null, today, lastPayslipCheck = null }) {
  const settings = profile?.settings || {};
  const weekStart = settings.weekStart === "Sun" ? "Sun" : "Mon";
  const all = summariseShifts(shifts, today);
  const week = weekSummary(shifts, today, weekStart);
  const month = moneySummary(shiftsInPeriod(shifts, { type: "range", ...monthRange(today) }), today);
  const unpaid = unpaidSummary(shifts, today);
  const overdue = unpaid.shifts.filter((s) => s.payday && s.payday < today);

  const byEmp = new Map();
  for (const s of unpaid.shifts) {
    const k = s.employer || "No employer";
    const e = byEmp.get(k) || { employer: k, amount: 0, shifts: 0 };
    e.amount += s.earnings || 0;
    e.shifts += 1;
    byEmp.set(k, e);
  }

  const issue = lastPayslipCheck?.check && lastPayslipCheck.check.result !== "matched"
    ? [{
        result: lastPayslipCheck.check.result,
        period: String(lastPayslipCheck.periodLabel || "").slice(0, 60),
        recordedGross: round2(lastPayslipCheck.check.checks.gross.recorded),
        payslipGross: lastPayslipCheck.check.checks.gross.payslip,
        grossDifference: lastPayslipCheck.check.checks.gross.diff,
        hoursDifference: lastPayslipCheck.check.checks.hours.diff,
        checkedOn: lastPayslipCheck.checkedOn || today,
      }]
    : [];

  return {
    version: ZERO_CONTEXT_VERSION,
    today,
    profile: {
      firstName: profile?.first_name ? String(profile.first_name).slice(0, 40) : null,
      taxRegion: REGION[profile?.tax_region] || null,
      taxCode: settings.taxCode ? String(settings.taxCode).slice(0, 10) : null,
      studentLoan: settings.studentLoan && settings.studentLoan !== "none" ? String(settings.studentLoan).slice(0, 20) : null,
      pensionPercent: Number(settings.pensionPct) > 0 ? Number(settings.pensionPct) : null,
      hasOtherIncome: Number(profile?.other_income) > 0,
      weekStart,
      currency: "GBP",
    },
    upcomingShifts: all.future.slice(0, LIMITS.upcoming).map((s) => shiftFor(s, today)),
    recentShifts: [...all.past].reverse().slice(0, LIMITS.recent).map((s) => shiftFor(s, today)),
    earningsSummary: {
      thisWeek: { earned: week.earned, hoursWorked: week.hours, scheduled: week.scheduledEarnings, scheduledShifts: week.scheduledCount },
      thisMonth: { earned: month.earned, expected: month.expected, unpaid: month.unpaid, paid: month.paid, hoursWorked: month.hoursWorked, realHourlyRate: month.realRate },
      allTime: { earned: all.totalEarned, upcoming: all.totalUpcoming, shifts: shifts.length },
      taxYear: taxEstimate
        ? {
            year: taxEstimate.taxYear.key.replace("-", "/"),
            from: taxEstimate.taxYear.start,
            to: taxEstimate.taxYear.end,
            gross: round2(taxEstimate.grossEarnings),
            estimatedIncomeTax: round2(taxEstimate.estimatedIncomeTax),
            estimatedNationalInsurance: round2(taxEstimate.estimatedNI),
            estimatedTakeHome: round2(taxEstimate.estimatedTakeHome),
            effectiveRatePercent: Math.round((taxEstimate.effectiveRate || 0) * 1000) / 10,
            shifts: taxEstimate.shiftCount,
            isEstimate: true,
          }
        : null,
    },
    unpaidMoney: {
      total: unpaid.amount,
      shifts: unpaid.count,
      overdueTotal: round2(overdue.reduce((n, s) => n + (s.earnings || 0), 0)),
      overdueShifts: overdue.length,
      oldestDate: unpaid.shifts.length ? unpaid.shifts.map((s) => s.date).sort()[0] : null,
      byEmployer: [...byEmp.values()].map((e) => ({ ...e, amount: round2(e.amount) })).sort((a, b) => b.amount - a.amount).slice(0, 3),
      nextPayday: all.nextPayday,
    },
    travelSummary: {
      thisMonth: month.travelWorked,
      shareOfEarnedPercent: month.travelSharePct,
      employers: employerRates(shifts).slice(0, LIMITS.employers).map((e) => ({ employer: e.name, realHourlyRate: round2(e.realRate), shifts: e.shifts })),
    },
    payslipIssues: issue,
    // ZC 160: each employer's own tax settings and this tax year's basic
    // estimate, so Zero never mixes up two employers' codes.
    employerTax: employerTax
      ? employerTaxContext(employerTax)
          .filter((e) => e.hasTaxSettings || e.estimate.gross > 0)
          .slice(0, LIMITS.employers)
          .map((e) => ({
            employer: String(e.employer).slice(0, 60),
            hasTaxSettings: e.hasTaxSettings,
            taxCode: s10(e.taxCode),
            region: e.region,
            payFrequency: e.payFrequency,
            niCategory: e.niCategory,
            studentLoanPlan: e.studentLoanPlan,
            postgraduateLoan: e.postgraduateLoan,
            estimate: {
              gross: round2(e.estimate.gross),
              incomeTax: e.hasTaxSettings ? round2(e.estimate.incomeTax) : null,
              nationalInsurance: e.hasTaxSettings ? round2(e.estimate.nationalInsurance) : null,
              studentLoan: e.hasTaxSettings ? round2(e.estimate.studentLoan) : null,
              postgraduateLoan: e.hasTaxSettings ? round2(e.estimate.postgraduateLoan) : null,
              takeHome: e.hasTaxSettings ? round2(e.estimate.takeHome) : null,
              basis: e.estimate.basis,
            },
          }))
      : [],
  };
}
