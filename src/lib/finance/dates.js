// Date helpers for money calculations.
// ZC 020 baseline: this is the existing behaviour, which takes "today" from
// UTC. Replaced with Europe/London handling in the follow-up fix.

/** Today's date as YYYY-MM-DD, taken from UTC (existing behaviour). */
export function todayISO(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
