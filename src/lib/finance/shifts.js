// Shift maths: hours, earnings, totals and real hourly rate.
// Pure functions only (no React, no Supabase) so every rule is testable.
// ZC 020: moved here from App.jsx, AddShiftForm.jsx, ShiftComparison.jsx
// and ZeroTab.jsx.
// ZC 021 (deterministic): invalid times or numbers now give 0 instead of
// NaN, shifts on the same date always sort the same way, and money totals
// are rounded to the penny. Valid inputs give the same results as before.

const round2 = (n) => Math.round(n * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// "HH:MM" with HH 0–23 and MM 0–59, else null.
function parseClock(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  return h < 24 && mm < 60 ? h * 60 + mm : null;
}

/**
 * Paid hours between two "HH:MM" clock times, rounded to 2 decimal places.
 * An end time earlier than the start means the shift ran past midnight.
 * Missing or invalid times give 0. A start equal to the end gives 0
 * (not 24 hours).
 */
export function calcHours(start, end) {
  if (!start || !end) return 0;
  const s = parseClock(start);
  const e = parseClock(end);
  if (s === null || e === null) return 0;
  let mins = e - s;
  if (mins < 0) mins += 24 * 60;
  return round2(mins / 60);
}

/** Gross pay for one shift, rounded to the penny. */
export function shiftEarnings(hours, rate) {
  return round2(num(hours) * num(rate));
}

// Oldest first; same day by start time, then id, so order never varies.
function byDateThenStart(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const sa = a.start || "";
  const sb = b.start || "";
  if (sa !== sb) return sa < sb ? -1 : 1;
  return String(a.id ?? "") < String(b.id ?? "") ? -1 : String(a.id ?? "") > String(b.id ?? "") ? 1 : 0;
}

/** Add `earnings` to each shift and sort oldest first. */
export function enrichShifts(shifts) {
  return shifts
    .map((s) => ({ ...s, earnings: shiftEarnings(s.hours, s.rate) }))
    .sort(byDateThenStart);
}

const sum = (list, pick) => round2(list.reduce((n, s) => n + num(pick(s)), 0));

/**
 * Headline totals for the app.
 * `today` is an ISO date; shifts dated before it are "past", the rest
 * (including today) are "upcoming".
 */
export function summariseShifts(enriched, today) {
  const past = enriched.filter((s) => s.date < today);
  const future = enriched.filter((s) => s.date >= today);
  const paydays = enriched.map((s) => s.payday).filter(Boolean).filter((d) => d >= today).sort();
  return {
    past,
    future,
    totalEarned: sum(past, (s) => s.earnings),
    totalUpcoming: sum(future, (s) => s.earnings),
    totalUnpaid: sum(enriched.filter((s) => !s.paid && s.date < today), (s) => s.earnings),
    nextPayday: paydays[0] || null,
    nextShift: future.length > 0 ? future[0] : null,
    allEarnings: sum(enriched, (s) => s.earnings),
    totalTravelCost: sum(enriched, (s) => s.travelCost),
    totalHours: sum(enriched, (s) => s.hours),
  };
}

/** Pay per hour once travel is taken off. 0 when there are no hours. */
export function realHourlyRate(gross, travel, hours) {
  return num(hours) > 0 ? (num(gross) - num(travel)) / num(hours) : 0;
}

/** Per-employer totals and real rate after travel, best paying first. */
export function employerRates(shifts) {
  const byEmp = {};
  shifts.forEach((sh) => {
    const e = (sh.employer && sh.employer.trim()) || "Other";
    const b = (byEmp[e] = byEmp[e] || { earn: 0, travel: 0, hours: 0, shifts: 0 });
    b.earn += sh.earnings;
    b.travel += sh.travelCost || 0;
    b.hours += sh.hours;
    b.shifts += 1;
  });
  return Object.entries(byEmp)
    .map(([name, v]) => ({
      name,
      realRate: v.hours > 0 ? Math.round(((v.earn - v.travel) / v.hours) * 100) / 100 : 0,
      hours: Math.round(v.hours * 10) / 10,
      earned: Math.round(v.earn * 100) / 100,
      shifts: v.shifts,
    }))
    .sort((a, b) => b.realRate - a.realRate);
}
