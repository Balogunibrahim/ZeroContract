// Money screen periods and summaries (ZC 070).
// No new money rules: this only picks which shifts fall in a period and
// passes them to the existing tested functions (summariseShifts,
// realHourlyRate, totalsFor, and the payslip pay periods). "Earned" is
// shifts dated before today, "expected" is today onwards, "unpaid" is
// earned and not marked paid — the same meanings as Home and Work.
import { summariseShifts, realHourlyRate } from "./shifts";
import { addDaysISO, weekRange } from "./home";
import { totalsFor } from "./work";
import { paydaysFor, defaultPayPeriod, shiftsForPeriod } from "./payslip";

const round2 = (n) => Math.round(n * 100) / 100;

export const PERIODS = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "pay", label: "Pay period" },
  { id: "custom", label: "Custom" },
];

/** Calendar month containing `today`, moved by `offset` months. */
export function monthRange(today, offset = 0) {
  const [y, m] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  return { start: first.toISOString().slice(0, 10), end: last.toISOString().slice(0, 10) };
}

/** Week containing `today`, moved by `offset` weeks. */
export function weekRangeAt(today, weekStart = "Mon", offset = 0) {
  return weekRange(addDaysISO(today, offset * 7), weekStart);
}

/** Paydays across all employers, newest first (from the payslip engine). */
export function allPaydays(shifts) {
  return paydaysFor(shifts || [], undefined);
}

/**
 * Default pay period for Money: the next payday still to come (what you're
 * expecting), else the payslip engine's default (latest payday on or before
 * today). null when no shift has a payday.
 */
export function defaultPayday(shifts, today) {
  const days = allPaydays(shifts);
  if (!days.length) return null;
  const upcoming = days.filter((d) => d >= today).sort();
  if (upcoming.length) return upcoming[0];
  const p = defaultPayPeriod(shifts, undefined, today);
  return p.type === "payday" ? p.payday : days[0];
}

/**
 * Resolve the chosen filter to a period.
 * @returns {{ type: "range", start, end } | { type: "payday", payday } | null}
 */
export function resolvePeriod({ kind, today, weekStart = "Mon", offset = 0, payday = null, custom = {} }) {
  if (kind === "week") return { type: "range", ...weekRangeAt(today, weekStart, offset) };
  if (kind === "month") return { type: "range", ...monthRange(today, offset) };
  if (kind === "pay") return payday ? { type: "payday", payday } : null;
  if (kind === "custom") {
    if (!custom.start || !custom.end || custom.end < custom.start) return null;
    return { type: "range", start: custom.start, end: custom.end };
  }
  return null;
}

/** Shifts in a period. Pay periods use the payslip engine's rule (same payday). */
export function shiftsInPeriod(shifts, period) {
  if (!period) return [];
  return shiftsForPeriod(shifts || [], { period });
}

/**
 * The Money summary for a set of shifts.
 * realRate: (earned − travel on worked shifts) ÷ hours worked, via
 * realHourlyRate; null with no hours worked.
 */
export function moneySummary(selected, today) {
  const s = summariseShifts(selected, today);
  const worked = totalsFor(s.past);
  const travelWorked = round2(s.past.reduce((n, x) => n + (Number(x.travelCost) || 0), 0));
  const unpaidShifts = s.past.filter((x) => !x.paid);
  const paid = totalsFor(selected.filter((x) => x.paid));
  return {
    earned: s.totalEarned,
    expected: s.totalUpcoming,
    unpaid: s.totalUnpaid,
    paid: paid.gross,
    workedCount: worked.count,
    scheduledCount: s.future.length,
    hoursWorked: worked.hours,
    hoursScheduled: totalsFor(s.future).hours,
    travel: s.totalTravelCost,
    travelWorked,
    travelShare: s.totalEarned > 0 ? travelWorked / s.totalEarned : null,
    travelSharePct: s.totalEarned > 0 ? Math.round((travelWorked / s.totalEarned) * 100) : null,
    realRate: worked.hours > 0 ? round2(realHourlyRate(s.totalEarned, travelWorked, worked.hours)) : null,
    unpaidShifts,
    unpaidCount: unpaidShifts.length,
    paidCount: paid.count,
    total: selected.length,
  };
}
