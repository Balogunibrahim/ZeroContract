// Display formatting shared by screens and the finance helpers.
import { currencyCode } from "./currency";

const moneyFormatters = new Map();

/** Cached en-GB currency formatter, always 2 decimal places. */
export function formatterFor(currency) {
  if (!moneyFormatters.has(currency)) {
    moneyFormatters.set(currency, new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }
  return moneyFormatters.get(currency);
}

/** "£1,234.50" / "−£12.40" (true minus sign). signed: "+£5.00" for positives. */
export function formatAmount(amount, currency = currencyCode(), { signed = false } = {}) {
  const n = Number(amount) || 0;
  const body = formatterFor(currency).format(Math.abs(n));
  if (n < 0) return `−${body}`;
  if (signed && n > 0) return `+${body}`;
  return body;
}

/**
 * Estimates rounded to the nearest pound: "£3,210" (ZC 070). Display only,
 * so an estimate never looks more precise than it is.
 */
export function formatWholeAmount(amount, currency = currencyCode()) {
  const n = Math.round(Number(amount) || 0);
  const body = new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(Math.abs(n));
  return n < 0 ? `−${body}` : body;
}

/** 7.75 → "7h 45m", 8 → "8h", 0.5 → "30m". */
export function formatHours(hours) {
  const totalMins = Math.round((Number(hours) || 0) * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** ISO date → Date at UTC midnight (safe for formatting with timeZone UTC). */
const utcDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** "Tuesday 6 October" */
export function formatLongDate(iso) {
  return utcDate(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

/** "Thu 9 Oct" */
export function formatShortDate(iso) {
  return utcDate(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** "Thursday" */
export function formatWeekday(iso) {
  return utcDate(iso).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
}

/** "5 to 11 Oct", "28 Sep to 4 Oct", "1 Dec 2026 to 3 Jan 2027" (ZC 070). */
export function formatDateRange(start, end) {
  const s = utcDate(start);
  const e = utcDate(end);
  const f = (d, o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  if (s.getUTCFullYear() !== e.getUTCFullYear()) return `${f(s, { day: "numeric", month: "short", year: "numeric" })} to ${f(e, { day: "numeric", month: "short", year: "numeric" })}`;
  if (s.getUTCMonth() !== e.getUTCMonth()) return `${f(s, { day: "numeric", month: "short" })} to ${f(e, { day: "numeric", month: "short" })}`;
  return `${f(s, { day: "numeric" })} to ${f(e, { day: "numeric", month: "short" })}`;
}

/** "October 2026" */
export function formatMonthYear(iso) {
  return utcDate(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
