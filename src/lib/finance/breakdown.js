// Earnings breakdown (ZC 071): gross, estimated tax, estimated take home,
// travel and effective hourly rate for any period.
//
// Period tax: UK tax is worked out over a whole tax year, so a week or month
// has no tax figure of its own. Rather than invent new tax rules, a period's
// tax and take home are its SHARE of the existing tax year estimate
// (taxEstimateForShifts, unchanged), in proportion to the gross earned in
// the period:
//     period income tax = tax year income tax × (period gross ÷ tax year gross)
// and the same for National Insurance, student loan and pension. Across a
// whole tax year the shares add up to the tax year estimate. A period that
// spans two tax years takes its share from each year separately.
import { taxEstimateForShifts } from "./tax";
import { taxYearFor } from "./dates";
import { realHourlyRate } from "./shifts";
import { totalsFor } from "./work";
import { estimateTax } from "../../utils/taxUtils";

const round2 = (n) => Math.round(n * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * A period's share of the tax year estimate.
 * @param {object} args
 * @param {Array} args.allShifts  every enriched shift (the tax year estimate needs them all)
 * @param {Array} args.selected   the period's shifts
 * @param {object} args.profile
 * @returns {null | { gross, incomeTax, ni, studentLoan, pension, deductions, takeHome, taxYears: string[] }}
 *   null when there is no tax estimate (no profile, or tax skipped).
 */
export function periodTaxShare({ allShifts, selected, profile }) {
  if (!profile || profile.tax_region === "skip") return null;
  const byYear = new Map();
  for (const s of selected || []) {
    const year = taxYearFor(s.date);
    const entry = byYear.get(year.key) || { year, gross: 0 };
    entry.gross += num(s.earnings);
    byYear.set(year.key, entry);
  }
  const out = { gross: 0, incomeTax: 0, ni: 0, studentLoan: 0, pension: 0, deductions: 0, takeHome: 0, taxYears: [] };
  for (const { year, gross } of byYear.values()) {
    const est = taxEstimateForShifts(allShifts || [], profile, year.start);
    if (!est) return null;
    const share = est.grossEarnings > 0 ? gross / est.grossEarnings : 0;
    out.gross += gross;
    out.incomeTax += num(est.estimatedIncomeTax) * share;
    out.ni += num(est.estimatedNI) * share;
    out.studentLoan += num(est.estimatedStudentLoan) * share;
    out.pension += num(est.estimatedPension) * share;
    out.taxYears.push(year.key);
  }
  for (const k of ["gross", "incomeTax", "ni", "studentLoan", "pension"]) out[k] = round2(out[k]);
  out.deductions = round2(out.incomeTax + out.ni + out.studentLoan);
  out.takeHome = round2(out.gross - out.deductions - out.pension);
  out.taxYears.sort();
  return out;
}

/**
 * Full breakdown for the period's shifts (worked and scheduled).
 *   realRate:      (gross − travel) ÷ hours, before tax (realHourlyRate)
 *   effectiveRate: (estimated take home − travel) ÷ hours, the estimated pay
 *                  per hour you keep after tax and travel
 */
export function earningsBreakdown({ allShifts, selected, profile }) {
  const totals = totalsFor(selected || []);
  const travel = round2((selected || []).reduce((n, s) => n + num(s.travelCost), 0));
  const tax = periodTaxShare({ allShifts, selected, profile });
  const hours = totals.hours;
  return {
    gross: totals.gross,
    hours,
    shiftCount: totals.count,
    travel,
    tax,
    realRate: hours > 0 ? round2(realHourlyRate(totals.gross, travel, hours)) : null,
    afterTravel: tax ? round2(tax.takeHome - travel) : null,
    effectiveRate: tax && hours > 0 ? round2(realHourlyRate(tax.takeHome, travel, hours)) : null,
  };
}

/**
 * Parts of a tax year estimate for the split bar, with each part's share of
 * gross (0 to 100) and the pence kept per £1. Moved here from MoneyTab.
 */
export function takeHomeSplit(estimate) {
  const gross = num(estimate?.grossEarnings);
  const parts = [
    { key: "home", value: num(estimate?.estimatedTakeHome) },
    { key: "tax", value: num(estimate?.estimatedIncomeTax) },
    { key: "ni", value: num(estimate?.estimatedNI) },
    { key: "loan", value: num(estimate?.estimatedStudentLoan) },
    { key: "pension", value: num(estimate?.estimatedPension) },
  ]
    .filter((p) => ["home", "tax", "ni"].includes(p.key) || p.value > 0)
    .map((p) => ({ ...p, pct: gross > 0 ? (p.value / gross) * 100 : 0 }));
  return {
    gross,
    parts,
    keepPence: gross > 0 ? Math.round((num(estimate?.estimatedTakeHome) / gross) * 100) : null,
    effectivePct: Math.round(num(estimate?.effectiveRate) * 1000) / 10,
  };
}

/**
 * What an extra shift is worth once tax and travel are taken off (Compare
 * shifts). The tax on the shift is the difference in the tax estimate with
 * and without it. Moved unchanged from ShiftComparison.
 */
export function offerNet({ gross, hours, travelCost, baseIncome, region, taxOpts }) {
  const withShift = estimateTax(baseIncome + gross, 0, region, taxOpts);
  const withoutShift = estimateTax(baseIncome, 0, region, taxOpts);
  const deduction = Math.max(0, withShift.totalDeductions - withoutShift.totalDeductions);
  const net = gross - deduction - travelCost;
  return { deduction, net, netPerHour: hours > 0 ? net / hours : 0 };
}
