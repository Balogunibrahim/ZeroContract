// Payslip discrepancy engine (ZC 081). Compares what a payslip says with the
// shifts recorded in Zero and returns one of four results:
//
//   matched      gross pay matches (within £1), and hours match if given
//   partial      gross and hours were both given and only one of them matches
//   difference   gross pay differs, and hours differ or weren't given
//   unverifiable no recorded shifts for the period, or no usable gross pay
//
// Gross is compared with the existing comparePayslip rule (£1 tolerance,
// unchanged). Hours match within a quarter of an hour. Everything is
// rounded to the penny or 0.01h, so the same inputs always give the same
// result. Deductions are compared for information only: the recorded side
// is an estimate (the period's share of the tax year estimate) and never
// changes the result.
import { comparePayslip, MATCH_TOLERANCE } from "./payslip";
import { periodTaxShare } from "./breakdown";
import { totalsFor } from "./work";
import { formatAmount } from "../format";

export const HOURS_TOLERANCE = 0.25;
export const RESULTS = ["matched", "partial", "difference", "unverifiable"];

const round2 = (n) => Math.round(n * 100) / 100;

/** "" / null / undefined → null; numbers and numeric strings → number; anything else → NaN. */
function toNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

const pct = (diff, base) => (base > 0 ? Math.round((diff / base) * 1000) / 10 : null);

/**
 * @param {object} args
 * @param {Array}  args.matched   recorded shifts for the payslip's employer and pay period
 * @param {object} args.payslip   { grossPay, hoursPaid, netPay, incomeTax, nationalInsurance, pension, studentLoan } (numbers or strings)
 * @param {object} [args.period]  the pay period used ({ type: "payday" | "range", ... })
 * @param {Array}  [args.allShifts]  every shift, for the deductions estimate
 * @param {object} [args.profile]    for the deductions estimate
 */
export function checkPayslip({ matched = [], payslip = {}, period = null, allShifts = null, profile = null }) {
  const recorded = totalsFor(matched);
  const gross = toNumber(payslip.grossPay);
  const hours = toNumber(payslip.hoursPaid);
  const grossOk = gross !== null && !Number.isNaN(gross) && gross >= 0;
  const hoursGiven = hours !== null && !Number.isNaN(hours) && hours >= 0;

  // Gross uses the existing rule so this agrees with what users saw before.
  const base = comparePayslip(matched, { gross: grossOk ? String(gross) : "", hoursPaid: hoursGiven ? String(hours) : "" });

  const grossCheck = {
    key: "gross",
    recorded: recorded.gross,
    payslip: grossOk ? round2(gross) : null,
    diff: grossOk ? base.diff : null,
    pct: grossOk ? pct(base.diff, recorded.gross) : null,
    status: !grossOk ? "missing" : Math.abs(base.diff) <= MATCH_TOLERANCE ? "match" : "differ",
  };
  const hoursDiff = hoursGiven ? round2(hours - recorded.hours) : null;
  const hoursCheck = {
    key: "hours",
    recorded: recorded.hours,
    payslip: hoursGiven ? round2(hours) : null,
    diff: hoursDiff,
    pct: hoursGiven ? pct(hoursDiff, recorded.hours) : null,
    status: !hoursGiven ? "missing" : Math.abs(hoursDiff) <= HOURS_TOLERANCE ? "match" : "differ",
  };

  // Implied hourly rate (information only).
  const recordedRate = recorded.hours > 0 ? round2(recorded.gross / recorded.hours) : null;
  const payslipRate = grossOk && hoursGiven && hours > 0 ? round2(gross / hours) : null;
  const rateCheck = {
    key: "rate",
    recorded: recordedRate,
    payslip: payslipRate,
    diff: recordedRate !== null && payslipRate !== null ? round2(payslipRate - recordedRate) : null,
    status: recordedRate === null || payslipRate === null ? "missing" : Math.abs(payslipRate - recordedRate) < 0.01 ? "match" : "differ",
  };

  // Deductions: the payslip's own figures, and Zero's estimate for comparison.
  const ded = ["incomeTax", "nationalInsurance", "pension", "studentLoan"].map((k) => toNumber(payslip[k]));
  const dedGiven = ded.some((v) => v !== null && !Number.isNaN(v));
  const payslipDeductions = dedGiven ? round2(ded.reduce((n, v) => n + (v > 0 ? v : 0), 0)) : null;
  const share = allShifts && profile ? periodTaxShare({ allShifts, selected: matched, profile }) : null;
  const estimatedDeductions = share ? round2(share.deductions + share.pension) : null;
  const deductionsCheck = {
    key: "deductions",
    recorded: estimatedDeductions, // estimate
    payslip: payslipDeductions,
    diff: estimatedDeductions !== null && payslipDeductions !== null ? round2(payslipDeductions - estimatedDeductions) : null,
    status: "info",
  };

  // Does the payslip add up? net ≈ gross − listed deductions (other deductions may exist).
  const net = toNumber(payslip.netPay);
  const netGiven = net !== null && !Number.isNaN(net);
  const unexplained = grossOk && netGiven && dedGiven ? round2(gross - payslipDeductions - net) : null;

  let result;
  if (matched.length === 0 || !grossOk) result = "unverifiable";
  else if (grossCheck.status === "match") result = hoursCheck.status === "differ" ? "partial" : "matched";
  else result = hoursCheck.status === "match" ? "partial" : "difference";

  const reasons = possibleReasons({ result, grossCheck, hoursCheck, rateCheck, period, noShifts: matched.length === 0, unexplained });
  return {
    result,
    checks: { gross: grossCheck, hours: hoursCheck, rate: rateCheck, deductions: deductionsCheck },
    recorded: { shiftCount: recorded.count, hours: recorded.hours, gross: recorded.gross, unpaidCount: matched.filter((s) => !s.paid).length },
    otherDeductions: unexplained !== null && Math.abs(unexplained) > MATCH_TOLERANCE ? unexplained : null,
    reasons,
    action: recommendedAction({ result, grossCheck, noShifts: matched.length === 0, unpaid: matched.some((s) => !s.paid) }),
  };
}

/** Neutral, possible explanations, most likely first. Keys plus plain words. */
export function possibleReasons({ result, grossCheck, hoursCheck, rateCheck, period, noShifts, unexplained }) {
  const out = [];
  const add = (key, text) => out.push({ key, text });
  if (result === "unverifiable") {
    if (noShifts) add("no_shifts", "No shifts are recorded for this employer and pay period.");
    else add("no_gross", "The payslip's gross pay hasn't been entered.");
    return out;
  }
  const lower = grossCheck.status === "differ" && grossCheck.diff < 0;
  const higher = grossCheck.status === "differ" && grossCheck.diff > 0;
  if (lower && hoursCheck.status === "differ" && hoursCheck.diff < 0) add("fewer_hours", "The payslip pays for fewer hours than you recorded. Some hours may be missing, or due in the next pay period.");
  if (lower && hoursCheck.status === "match") add("rate", "The hours match but the pay is lower, so a different hourly rate may have been used.");
  if (lower && hoursCheck.status === "missing") add("unknown_lower", "A shift may not be on this payslip, a different rate may have been used, or it may be paid next time.");
  if (higher) add("extra_pay", "This could include holiday pay, a bonus, overtime, back pay or a shift you didn't record.");
  if (grossCheck.status === "match" && hoursCheck.status === "differ") add("hours_differ_pay_matches", "The pay matches but the hours don't, so the hours may be recorded differently, for example unpaid breaks.");
  if (rateCheck.status === "differ" && !out.some((r) => r.key === "rate")) add("rate_seen", `The payslip works out at ${formatAmount(rateCheck.payslip)} an hour against ${formatAmount(rateCheck.recorded)} recorded.`);
  if ((lower || higher) && period?.type === "range") add("timing", "Pay periods don't always line up with dates. Some shifts may be paid on an earlier or later payslip.");
  if (unexplained !== null && Math.abs(unexplained) > MATCH_TOLERANCE) add("other_deductions", "The net pay isn't gross minus the listed deductions, so there may be other deductions or additions on the payslip.");
  return out;
}

/** One recommended next step. */
export function recommendedAction({ result, grossCheck, noShifts, unpaid }) {
  if (result === "unverifiable") {
    return noShifts
      ? { key: "add_shifts", text: "Check the pay period, or add the shifts this payslip covers, then check again." }
      : { key: "enter_gross", text: "Enter the gross pay from the payslip to compare." };
  }
  if (result === "matched") {
    return unpaid
      ? { key: "mark_paid", text: "Everything lines up. You can mark these shifts as paid." }
      : { key: "none", text: "Everything lines up. Nothing to do." };
  }
  if (grossCheck.status === "differ" && grossCheck.diff > 0) {
    return { key: "review_extra", text: "Check whether this payslip includes holiday pay, a bonus or a shift you didn't record. If not, ask payroll what the extra is for." };
  }
  return { key: "contact", text: "Check your recorded shifts for this period first. If they're right, ask your employer or payroll to explain the difference." };
}
