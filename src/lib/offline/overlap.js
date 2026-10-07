// Does a pending shift clash with one already saved? (ZC 121)
// Compares times on a real timeline so overnight shifts (end before start)
// are handled. No money is calculated here.

const minutes = (t) => {
  const [h, m] = String(t || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : null;
};
const dayIndex = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);

/** [start, end) in minutes since the epoch day, or null when times are missing. */
export function shiftSpan(s) {
  const a = minutes(s.start), b = minutes(s.end);
  if (!s.date || a === null || b === null) return null;
  const base = dayIndex(s.date) * 1440;
  return [base + a, base + (b <= a ? b + 1440 : b)];
}

/** The saved shift this one overlaps, or null. Same date with missing times counts as a clash. */
export function findOverlap(pending, saved) {
  const p = shiftSpan(pending);
  for (const s of saved) {
    if (s.id === pending.id) continue;
    const q = shiftSpan(s);
    if (!p || !q) {
      if (s.date === pending.date) return s;
      continue;
    }
    if (p[0] < q[1] && q[0] < p[1]) return s;
  }
  return null;
}
