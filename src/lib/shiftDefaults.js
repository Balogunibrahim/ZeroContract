// Fast shift entry (ZC 050): reuse what the user already told us.
// Pure functions over the app's shift objects ({ date, start, end, rate,
// employer, workAddress, travelMode, travelCost, distanceKm }) and the
// employer picker list ({ name, rate }). No money maths lives here: earnings
// are still calcHours × rate from lib/finance/shifts.

export const FALLBACK_TIMES = { start: "09:00", end: "17:00" };

const key = (name) => String(name || "").trim().toLowerCase();

// Most recently dated first; same date by later start, so the order is stable.
function byRecent(shifts) {
  return [...(shifts || [])].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (a.start || "") < (b.start || "") ? 1 : (a.start || "") > (b.start || "") ? -1 : 0;
  });
}

/** The latest shift for an employer (case insensitive), or null. */
export function lastShiftFor(name, shifts) {
  const k = key(name);
  if (!k) return null;
  return byRecent(shifts).find((s) => key(s.employer) === k) || null;
}

/**
 * Employers to offer as one tap choices: the ones on the most recent shifts
 * first, then saved employers never used on a shift. Names keep the casing
 * from the employer list when there is one.
 */
export function recentEmployers(shifts, employers = [], limit = 4) {
  const saved = new Map((employers || []).map((e) => [key(e.name), e]));
  const seen = new Set();
  const out = [];
  const push = (name, rate) => {
    const k = key(name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    const known = saved.get(k);
    out.push({ name: known ? known.name : String(name).trim(), rate: known ? Number(known.rate) : Number(rate) || 0 });
  };
  byRecent(shifts).forEach((s) => push(s.employer, s.rate));
  (employers || []).forEach((e) => push(e.name, e.rate));
  return out.slice(0, limit);
}

/**
 * What we already know for an employer. The rate comes from the employer
 * list (the user's configured rate, same as before ZC 050), falling back to
 * the last shift's rate. Times, workplace and travel come from the last
 * shift there. Only fields we actually know are returned.
 */
export function defaultsForEmployer(name, shifts, employers = []) {
  const k = key(name);
  if (!k) return {};
  const out = {};
  const emp = (employers || []).find((e) => key(e.name) === k);
  const last = lastShiftFor(name, shifts);
  const rate = emp && Number(emp.rate) > 0 ? Number(emp.rate) : last && Number(last.rate) > 0 ? Number(last.rate) : null;
  if (rate) out.rate = String(rate);
  if (last) {
    if (last.start && last.end) { out.start = last.start; out.end = last.end; }
    if (last.workAddress) {
      out.workAddress = last.workAddress;
      if (last.travelMode) out.travelMode = last.travelMode;
      // Travel belongs to the workplace, so only reuse it with that address.
      if (Number(last.travelCost) > 0) out.travelCost = String(Number(last.travelCost));
      if (last.distanceKm) out.distanceKm = last.distanceKm;
    }
  }
  return out;
}

export function blankForm(today, lastWorkAddress = "") {
  return {
    date: today,
    start: FALLBACK_TIMES.start,
    end: FALLBACK_TIMES.end,
    rate: "",
    payday: "",
    paid: false,
    notes: "",
    travelCost: "0",
    workAddress: lastWorkAddress || "",
    travelMode: "driving",
    employer: "",
    distanceKm: null,
  };
}

/** A new shift prefilled with the most recently used employer and its defaults. */
export function initialNewShift({ shifts, employers, today, lastWorkAddress }) {
  const base = blankForm(today, lastWorkAddress);
  const recent = recentEmployers(shifts, employers, 1)[0];
  if (!recent) return base;
  return { ...base, employer: recent.name, ...defaultsForEmployer(recent.name, shifts, employers) };
}

/** Form values from an existing shift (edit). */
export function formFromShift(s) {
  return {
    date: s.date,
    start: s.start || "",
    end: s.end || "",
    rate: s.rate != null ? String(s.rate) : "",
    payday: s.payday || "",
    paid: !!s.paid,
    notes: s.notes || "",
    travelCost: String(s.travelCost || 0),
    workAddress: s.workAddress || "",
    travelMode: s.travelMode || "driving",
    employer: s.employer || "",
    distanceKm: s.distanceKm || null,
    actualStart: s.actualStart || "",
    actualEnd: s.actualEnd || "",
    breakMinutes: s.breakMinutes ? String(s.breakMinutes) : "",
    hadTimesheet: !!(s.actualStart || s.actualEnd || s.breakMinutes),
  };
}

/**
 * Apply an employer's defaults without overwriting anything the user has
 * already changed by hand (`touched` is a Set of field names).
 */
export function applyEmployer(form, name, { shifts, employers, touched = new Set(), rateOnly = false }) {
  const d = defaultsForEmployer(name, shifts, employers);
  const next = { ...form, employer: name };
  const fields = rateOnly ? ["rate"] : Object.keys(d);
  for (const f of fields) if (d[f] !== undefined && !touched.has(f)) next[f] = d[f];
  // Switching employer: the previous employer's rate, workplace and travel
  // must not silently carry over when the new one has nothing on record.
  const switching = key(form.employer) !== key(name);
  if (switching) {
    const blanks = rateOnly ? { rate: "" } : { rate: "", workAddress: "", travelCost: "0", distanceKm: null, travelMode: "driving" };
    for (const [f, v] of Object.entries(blanks)) if (d[f] === undefined && !touched.has(f)) next[f] = v;
  }
  return next;
}

/** Quick date choices relative to today (UK date strings). */
export function quickDates(today) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return [
    { label: "Today", value: today },
    { label: "Tomorrow", value: d.toISOString().slice(0, 10) },
  ];
}
