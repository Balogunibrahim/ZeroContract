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
