// Payslip vs recorded shifts.
//
// Changed (audit fix 3): shifts used to be picked by the CALENDAR MONTH they
// were worked in ("this month" / "last month" / "all time"). A payslip
// rarely lines up with a calendar month (weekly, fortnightly and 4-weekly
// pay, and pay in arrears), so the comparison often looked wrong when it
// wasn't. A payslip is now matched to its actual pay period:
//   - { type: "payday", payday }: the shifts recorded as paid on that date
//     (every shift stores its payday), or
//   - { type: "range", start, end }: shifts worked between two dates
//     (inclusive), for shifts with no payday recorded.

const sameEmployer = (s, employer) => !employer || s.employer === employer;

/** Paydays recorded on this employer's shifts, newest first. */
export function paydaysFor(shifts, employer) {
  const set = new Set(shifts.filter((s) => sameEmployer(s, employer) && s.payday).map((s) => s.payday));
  return [...set].sort().reverse();
}

/** Calendar month before `today`, as an inclusive date range. */
function previousMonthRange(today) {
  const [y, m] = today.split("-").map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, "0");
  return { start: `${py}-${mm}-01`, end: `${py}-${mm}-${String(last).padStart(2, "0")}` };
}

/**
 * Sensible starting period: the most recent payday on or before today, else
 * the latest recorded payday, else last month's dates (editable).
 */
export function defaultPayPeriod(shifts, employer, today) {
  const paydays = paydaysFor(shifts, employer);
  const pastOrToday = paydays.find((d) => d <= today);
  if (pastOrToday) return { type: "payday", payday: pastOrToday };
  if (paydays.length) return { type: "payday", payday: paydays[0] };
  return { type: "range", ...previousMonthRange(today) };
}

/** Shifts for an employer in the chosen pay period. */
export function shiftsForPeriod(shifts, { employer, period }) {
  return shifts.filter((s) => {
    if (!sameEmployer(s, employer)) return false;
    if (period?.type === "payday") return s.payday === period.payday;
    if (period?.type === "range") {
      if (!period.start || !period.end) return false;
      return s.date >= period.start && s.date <= period.end;
    }
    return false;
  });
}

/** Plain English description, e.g. "the payslip paid on 3 Oct 2026". */
export function describePeriod(period) {
  const f = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (period?.type === "payday" && period.payday) return `the payslip paid on ${f(period.payday)}`;
  if (period?.type === "range" && period.start && period.end) return `shifts from ${f(period.start)} to ${f(period.end)}`;
  return "this pay period";
}

/** Differences of £1 or less count as a match. */
export const MATCH_TOLERANCE = 1;

/**
 * Compare what the payslip says with the recorded shifts.
 * `gross` and `hoursPaid` are the raw form strings ("" when not entered).
 */
export function comparePayslip(matched, { gross, hoursPaid }) {
  const expectedGross = Math.round(matched.reduce((n, s) => n + s.earnings, 0) * 100) / 100;
  const expectedHours = Math.round(matched.reduce((n, s) => n + s.hours, 0) * 100) / 100;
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
