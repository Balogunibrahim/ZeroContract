// Date helpers for money calculations. Zero Contract is a UK product, so
// "today", tax years and pay dates are all UK (Europe/London) dates.
//
// Changed (audit fix 2): todayISO used to take the date from UTC, so between
// midnight and 1am during British Summer Time the app still thought it was
// yesterday (shifts, unpaid totals and paydays were a day out).

const londonDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's UK date as YYYY-MM-DD. */
export function todayISO(now = new Date()) {
  return londonDate.format(now); // en-CA formats as YYYY-MM-DD
}

/** Whole days from `fromISO` to `toISO` (negative if `toISO` is earlier). */
export function daysBetween(fromISO, toISO) {
  const [y1, m1, d1] = fromISO.split("-").map(Number);
  const [y2, m2, d2] = toISO.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/**
 * The UK tax year containing an ISO date. Tax years run 6 April to 5 April.
 * @returns {{ key: string, start: string, end: string }} e.g. key "2026-27"
 */
export function taxYearFor(iso) {
  const y = Number(iso.slice(0, 4));
  const startYear = iso >= `${y}-04-06` ? y : y - 1;
  return {
    key: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`,
    start: `${startYear}-04-06`,
    end: `${startYear + 1}-04-05`,
  };
}
