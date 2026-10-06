// Payslip vs recorded shifts. ZC 020: moved unchanged out of
// components/PayslipChecker.jsx so the comparison can be tested.
// Baseline behaviour: shifts are matched by the CALENDAR MONTH of the shift
// date (this month / last month / all time).

function inMonth(dateISO, y, m) {
  const d = new Date(dateISO + "T00:00:00");
  return d.getFullYear() === y && d.getMonth() === m;
}

/** Shifts for an employer in the chosen period. */
export function shiftsForPeriod(shifts, { employer, period, now = new Date() }) {
  const y = now.getFullYear();
  const m = now.getMonth();
  return shifts.filter((s) => {
    if (employer && s.employer !== employer) return false;
    if (period === "thisMonth") return inMonth(s.date, y, m);
    if (period === "lastMonth") {
      const lm = new Date(y, m - 1, 1);
      return inMonth(s.date, lm.getFullYear(), lm.getMonth());
    }
    return true;
  });
}

/** Differences of £1 or less count as a match. */
export const MATCH_TOLERANCE = 1;

/**
 * Compare what the payslip says with the recorded shifts.
 * `gross` and `hoursPaid` are the raw form strings ("" when not entered).
 */
export function comparePayslip(matched, { gross, hoursPaid }) {
  const expectedGross = matched.reduce((n, s) => n + s.earnings, 0);
  const expectedHours = matched.reduce((n, s) => n + s.hours, 0);
  const paid = parseFloat(gross) || 0;
  const hasGross = gross !== "" && paid >= 0;
  const diff = Math.round((paid - expectedGross) * 100) / 100;
  const hoursDiff = hoursPaid !== "" ? Math.round(((parseFloat(hoursPaid) || 0) - expectedHours) * 10) / 10 : null;

  let kind = null; // "ok" | "under" | "over" | null (nothing to compare)
  if (hasGross && matched.length > 0) {
    if (Math.abs(diff) <= MATCH_TOLERANCE) kind = "ok";
    else if (diff < 0) kind = "under";
    else kind = "over";
  }
  return { expectedGross, expectedHours, paid, hasGross, diff, hoursDiff, kind };
}
