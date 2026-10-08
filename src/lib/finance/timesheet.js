// Timesheets (ZC 180): what was scheduled, what actually happened, and the
// figures a worker sends to an employer, for one shift or a group of shifts.
//
// Uses the existing engine: hours with calcHours, gross with the shift's
// `earnings` (shiftEarnings = hours x rate, from enrichShifts), real hourly
// rate with realHourlyRate, totals with totalsFor. No second earnings sum.
//
// Paid hours rule (paidHours), used when a shift is saved:
//   actual clock in and out recorded → actual time minus break
//   otherwise                       → scheduled time minus break (if one is recorded)
// A shift with no actual times and no break keeps exactly the hours it had
// before, so no existing figure changes.
//
// Actual times (database: shifts.actual_start_time and actual_end_time,
// PostgreSQL TIME, plus break_minutes INTEGER) are never subtracted as bare
// times. actualInterval() joins each time to the shift's date to make a
// UK (Europe/London) date and time: clock in on the shift date, clock out
// on the same date, or the next day when it is at or before the clock in
// (overnight; 00:00 means midnight at the end of the shift date). The
// duration is the real time between those two moments, so a night when the
// clocks change counts the hour gained or lost.
//
// Shift dates stay ISO strings compared as text, so a 20:00 to 01:15 shift
// stays on the day it starts.

import { calcHours, realHourlyRate } from "./shifts";
import { totalsFor } from "./work";
import { weekRange } from "./home";
import { monthRange } from "./money";

const round2 = (n) => Math.round(n * 100) / 100;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const validClock = (t) => typeof t === "string" && CLOCK.test(t);

/** Break in whole minutes (0 when blank or not a number). */
export function breakMinutesOf(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Whether a shift (or form) has actual clock in and out recorded. */
export function hasActualTimes(s) {
  return validClock(s?.actualStart) && validClock(s?.actualEnd);
}

// ---- Dates and times (Europe/London) ---------------------------------------------

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ISO date plus whole days, by calendar (no time zone involved). */
export function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** London's offset from UTC, in minutes, at an instant (0 in winter, 60 in summer). */
function londonOffsetAt(ms) {
  const p = Object.fromEntries(londonParts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
}

/**
 * The instant (ms since 1970) of a UK wall clock date and time.
 * In the hour skipped when the clocks go forward, the time is read as the
 * moment after the change; in the hour repeated when they go back, the first one.
 */
export function londonInstant(date, time) {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, Number(time.slice(0, 2)), Number(time.slice(3, 5)));
  const first = wall - londonOffsetAt(wall - 3600000) * 60000; // offset just before, so a repeated hour reads as the first
  const offset = londonOffsetAt(first);
  return wall - offset * 60000;
}

/**
 * Actual clock in and out as UK dates and times, and the minutes between.
 * null when clock in or out isn't recorded or there's no shift date.
 *   { start: "2026-10-03T20:07", end: "2026-10-04T01:22", minutes: 315, overnight: true }
 */
export function actualInterval(s) {
  if (!hasActualTimes(s) || !ISO_DATE.test(String(s?.date || ""))) return null;
  const overnight = toMin(s.actualEnd) <= toMin(s.actualStart);
  const endDate = overnight ? addDays(s.date, 1) : s.date;
  const minutes = Math.round((londonInstant(endDate, s.actualEnd) - londonInstant(s.date, s.actualStart)) / 60000);
  return { start: `${s.date}T${s.actualStart}`, end: `${endDate}T${s.actualEnd}`, minutes, overnight };
}

/**
 * Paid hours for a shift or the shift form, rounded to 2 decimal places.
 * See the rule at the top. Never negative.
 *   actual recorded: actualInterval minutes less the break
 *   otherwise:       scheduled hours (calcHours, unchanged) less the break
 */
export function paidHours(s) {
  const actual = actualInterval(s);
  const breakHours = breakMinutesOf(s.breakMinutes) / 60;
  const span = actual ? actual.minutes / 60 : calcHours(s.start, s.end);
  return Math.max(0, round2(span - breakHours));
}

/**
 * Minutes between a scheduled and an actual clock time, positive when the
 * actual time is later. Wraps across midnight to the nearest direction
 * (scheduled 00:00, clocked in 23:55 → −5).
 */
export function clockDifference(scheduled, actual) {
  if (!validClock(scheduled) || !validClock(actual)) return null;
  let d = toMin(actual) - toMin(scheduled);
  if (d > 720) d -= 1440;
  if (d < -720) d += 1440;
  return d;
}

/** "+7m late", "5m early", "on time"; `kind` "start" or "end". */
export function describeDifference(minutes, kind) {
  if (minutes === null || minutes === undefined) return null;
  if (minutes === 0) return kind === "start" ? "Started on time" : "Finished on time";
  const abs = Math.abs(minutes);
  const amount = abs >= 60 ? `${Math.floor(abs / 60)}h ${abs % 60 ? `${abs % 60}m` : ""}`.trim() : `${abs}m`;
  if (kind === "start") return minutes > 0 ? `Started ${amount} late` : `Started ${amount} early`;
  return minutes > 0 ? `Finished ${amount} late` : `Finished ${amount} early`;
}

/**
 * Everything a timesheet shows for one enriched shift. Only fields the shift
 * really has are set; actual times are null when not recorded (never guessed).
 */
export function shiftTimesheet(s, today) {
  const interval = actualInterval(s);
  const actual = !!interval;
  const travel = Number(s.travelCost) || 0;
  const breakMinutes = breakMinutesOf(s.breakMinutes);
  const scheduledHours = calcHours(s.start, s.end);
  const actualHours = actual ? round2(interval.minutes / 60) : null;
  const worked = Number(s.hours) || 0; // the saved paid hours (paidHours at save time)
  const gross = Number(s.earnings) || 0;
  return {
    id: s.id ?? null,
    date: s.date,
    employer: s.employer || null,
    scheduled: { start: s.start || null, end: s.end || null, hours: scheduledHours, overnight: !!(s.start && s.end && s.end < s.start) },
    actual: actual ? { start: s.actualStart, end: s.actualEnd, startAt: interval.start, endAt: interval.end, hours: actualHours, overnight: interval.overnight } : null,
    difference: actual
      ? { start: clockDifference(s.start, s.actualStart), end: clockDifference(s.end, s.actualEnd), hours: round2(actualHours - scheduledHours) }
      : null,
    breakMinutes: breakMinutes || null,
    workedHours: worked,
    rate: Number(s.rate) || 0,
    gross,
    travel: travel > 0 ? travel : null,
    realHourlyRate: travel > 0 && worked > 0 ? round2(realHourlyRate(gross, travel, worked)) : null,
    paid: !!s.paid,
    status: s.paid ? "Paid" : s.date < today ? "Unpaid" : "Not worked yet",
    notes: (s.notes || "").trim() || null,
  };
}

// ---- Choosing shifts ------------------------------------------------------------

export const EXPORT_PERIODS = [
  { id: "all", label: "All time" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
];

/**
 * Shifts for a timesheet export, oldest first.
 * period: "all" | "thisMonth" | "lastMonth" | "selected" (only `shiftId`)
 */
export function shiftsForExport(shifts, { employer = "", period = "all", unpaidOnly = false, shiftId = null, today }) {
  if (period === "selected") return shifts.filter((s) => s.id === shiftId);
  const range = period === "thisMonth" ? monthRange(today) : period === "lastMonth" ? monthRange(today, -1) : null;
  return shifts
    .filter((s) => (!employer || s.employer === employer) && (!unpaidOnly || !s.paid) && (!range || (s.date >= range.start && s.date <= range.end)))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.start || "") < (b.start || "") ? -1 : 1));
}

export const TIMESHEET_PERIODS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

/**
 * The Work timesheet view: worked shifts (dated up to today) in the period,
 * newest first, with hours, gross and real hourly rate.
 */
export function timesheetPeriod(shifts, period, today, weekStart = "Mon") {
  const range = period === "today" ? { start: today, end: today } : period === "week" ? weekRange(today, weekStart) : monthRange(today);
  const list = shifts
    .filter((s) => s.date >= range.start && s.date <= range.end && s.date <= today)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.start || "") < (b.start || "") ? 1 : -1));
  const totals = totalsFor(list);
  const travel = round2(list.reduce((n, s) => n + (Number(s.travelCost) || 0), 0));
  return { range, shifts: list, hours: totals.hours, gross: totals.gross, travel, realRate: totals.hours > 0 ? round2(realHourlyRate(totals.gross, travel, totals.hours)) : null };
}

// ---- CSV --------------------------------------------------------------------------

export const CSV_COLUMNS = [
  "Date", "Employer", "Scheduled Start", "Scheduled End", "Actual Start", "Actual End", "Break Minutes",
  "Worked Hours", "Hourly Rate", "Gross Earnings", "Travel Cost", "Real Hourly Rate", "Payment Status", "Notes",
];

/** One CSV field: quoted when it holds a comma, quote or line break. Formula characters are neutralised. */
export function csvField(v) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV text for the given enriched shifts (oldest first), with a totals line when there's more than one. */
export function timesheetCSV(shifts, today) {
  const rows = shifts.map((s) => shiftTimesheet(s, today));
  const money = (n) => (n === null ? "" : n.toFixed(2));
  const lines = rows.map((t) => [
    t.date, t.employer || "", t.scheduled.start || "", t.scheduled.end || "", t.actual?.start || "", t.actual?.end || "",
    t.breakMinutes ?? "", t.workedHours.toFixed(2), money(t.rate), money(t.gross), money(t.travel), money(t.realHourlyRate), t.status, t.notes || "",
  ].map(csvField).join(","));
  if (rows.length > 1) {
    const totals = totalsFor(shifts);
    lines.push(["Total", "", "", "", "", "", "", totals.hours.toFixed(2), "", totals.gross.toFixed(2), "", "", "", ""].map(csvField).join(","));
  }
  return [CSV_COLUMNS.join(","), ...lines].join("\n");
}

/** A safe file name: "timesheet-ross-2026-10-03.csv". */
export function timesheetFileName({ employer, date, ext }) {
  const slug = String(employer || "shifts").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shifts";
  return `timesheet-${slug}${date ? `-${date}` : ""}.${ext}`;
}
