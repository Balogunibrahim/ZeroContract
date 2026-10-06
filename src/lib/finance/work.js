// Work screen data (ZC 060). Pure functions over enriched shifts.
// "Completed" and "unpaid" use the same rule as the rest of the app: a shift
// dated before today is completed; completed and not marked paid is unpaid.
import { addDaysISO, weekRange } from "./home";

const round2 = (n) => Math.round(n * 100) / 100;
const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start || "") < (b.start || "") ? -1 : (a.start || "") > (b.start || "") ? 1 : 0);

/**
 * One status per shift, strongest signal first.
 *   paid      marked paid (any date)
 *   today     dated today, not paid
 *   upcoming  after today, not paid
 *   overdue   completed, unpaid, and its payday has passed
 *   unpaid    completed, unpaid (no payday, or payday still to come)
 */
export function shiftStatus(shift, today) {
  if (shift.paid) return "paid";
  if (shift.date === today) return "today";
  if (shift.date > today) return "upcoming";
  if (shift.payday && shift.payday < today) return "overdue";
  return "unpaid";
}

export const FILTERS = [
  { id: "all", label: "All" },
  { id: "upcoming", label: "Upcoming" },
  { id: "unpaid", label: "Unpaid" },
  { id: "paid", label: "Paid" },
];

/** Same meanings as before ZC 060: upcoming = today onwards, unpaid = completed and not paid. */
export function matchesFilter(shift, filter, today) {
  if (filter === "upcoming") return shift.date >= today;
  if (filter === "unpaid") return shift.date < today && !shift.paid;
  if (filter === "paid") return !!shift.paid;
  return true;
}

export function matchesSearch(shift, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return `${shift.employer || ""} ${shift.notes || ""} ${shift.workAddress || ""} ${shift.date}`.toLowerCase().includes(q);
}

/**
 * List view sections: Today, Upcoming (soonest first), Completed (most
 * recent first, capped at `completedLimit`, with the hidden count).
 */
export function workSections(shifts, today, { filter = "all", query = "", completedLimit = 10 } = {}) {
  const shown = (shifts || []).filter((s) => matchesFilter(s, filter, today) && matchesSearch(s, query));
  const todays = shown.filter((s) => s.date === today).sort(byDateAsc);
  const upcoming = shown.filter((s) => s.date > today).sort(byDateAsc);
  const completedAll = shown.filter((s) => s.date < today).sort((a, b) => -byDateAsc(a, b));
  const completed = completedAll.slice(0, completedLimit);
  return {
    today: todays,
    upcoming,
    completed,
    hiddenCompleted: completedAll.length - completed.length,
    total: shown.length,
    totals: totalsFor(shown),
  };
}

export function totalsFor(shifts) {
  return {
    count: shifts.length,
    hours: round2(shifts.reduce((n, s) => n + (s.hours || 0), 0)),
    gross: round2(shifts.reduce((n, s) => n + (s.earnings || 0), 0)),
  };
}

/**
 * Week view: seven days starting on the user's week start, each with its
 * shifts, plus totals. `offset` moves whole weeks from the current one.
 */
export function weekView(shifts, today, weekStart = "Mon", offset = 0) {
  const current = weekRange(today, weekStart);
  const start = addDaysISO(current.start, offset * 7);
  const end = addDaysISO(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysISO(start, i);
    return { date, isToday: date === today, shifts: (shifts || []).filter((s) => s.date === date).sort(byDateAsc) };
  });
  const inWeek = days.flatMap((d) => d.shifts);
  return { start, end, isCurrent: offset === 0, days, totals: totalsFor(inWeek) };
}
