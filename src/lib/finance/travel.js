// Travel cost rules. ZC 020: moved unchanged from utils/mapsUtils.js
// (which re-exports it, so existing imports keep working).

/**
 * Estimated ROUND TRIP travel cost in GBP from a one-way distance.
 * Driving: 45p per mile, approximated as 28p per km, both ways.
 * Transit: Google's fare both ways when known, otherwise null so the user
 * can type the real fare. Walking: free.
 */
export function estimateTravelCost(distanceKm, mode, fare) {
  if (mode === "walking") return 0;
  if (mode === "transit") {
    if (fare != null) return Math.round(fare * 2 * 100) / 100;
    return null;
  }
  return Math.round(distanceKm * 0.28 * 2 * 100) / 100;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const MODES = ["driving", "transit", "walking"];

/**
 * Travel page figures (ZC 071: moved from TravelTab, same results).
 * Shifts with no or unknown travel mode count as driving, as before.
 */
export function travelStats(shiftsWithTravel, totalTravelCost, totalEarnings, totalHours) {
  const count = (shiftsWithTravel || []).length;
  const modeTotals = { driving: 0, transit: 0, walking: 0 };
  for (const s of shiftsWithTravel || []) {
    const m = MODES.includes(s.travelMode) ? s.travelMode : "driving";
    modeTotals[m] += num(s.travelCost);
  }
  return {
    count,
    perShift: count ? totalTravelCost / count : 0,
    perHour: totalHours > 0 ? totalTravelCost / totalHours : 0,
    sharePct: totalEarnings > 0 ? Math.round((totalTravelCost / totalEarnings) * 100) : null,
    modeTotals,
  };
}

/** Travel cost summed into week buckets. `weekOf(date)` returns a bucket key. */
export function travelByWeek(shiftsWithTravel, bucketKeys, weekOf) {
  const totals = Object.fromEntries(bucketKeys.map((k) => [k, 0]));
  for (const s of shiftsWithTravel || []) {
    const k = weekOf(s.date);
    if (k in totals) totals[k] += num(s.travelCost);
  }
  return bucketKeys.map((k) => totals[k]);
}
