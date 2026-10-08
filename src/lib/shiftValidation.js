// Shift form validation (ZC 051). Inline, specific messages per field.
// errors block saving; warnings are shown but never block (the user may be
// right, e.g. a genuine 14 hour shift).
import { calcHours } from "./finance/shifts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function validDate(s) {
  if (!ISO_DATE.test(s || "")) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Read a money amount the way people type it: "12.50", "£12.50", " 12 ",
 * "12,50". Returns a number, null for blank, or NaN when it isn't a number.
 */
export function parseMoney(value) {
  const raw = String(value ?? "").trim().replace(/^£\s*/, "").replace(/\s+/g, "");
  if (raw === "") return null;
  const normal = /^\d+,\d{1,2}$/.test(raw) ? raw.replace(",", ".") : raw;
  if (!/^\d*\.?\d+$|^\d+\.$/.test(normal)) return NaN;
  return Number(normal);
}

export const LONG_SHIFT_HOURS = 16;
export const HIGH_RATE = 100;

/** @returns {{ errors: Record<string,string>, warnings: Record<string,string> }} */
export function validateShift(form) {
  const errors = {};
  const warnings = {};

  if (!form.date) errors.date = "Choose the date of the shift.";
  else if (!validDate(form.date)) errors.date = "That date isn't valid. Pick it from the calendar.";

  if (!form.start) errors.start = "Enter a start time.";
  else if (!CLOCK.test(form.start)) errors.start = "Enter the start time as hours and minutes, like 09:00.";
  if (!form.end) errors.end = "Enter an end time.";
  else if (!CLOCK.test(form.end)) errors.end = "Enter the end time as hours and minutes, like 17:00.";
  if (!errors.start && !errors.end) {
    if (form.start === form.end) errors.end = "End time can't be the same as the start time.";
    else {
      const h = calcHours(form.start, form.end);
      if (h > LONG_SHIFT_HOURS) warnings.end = `That's a ${Math.round(h * 10) / 10} hour shift. Check the start and end times.`;
    }
  }

  const rate = parseMoney(form.rate);
  if (rate === null) errors.rate = "Enter the hourly rate for this shift.";
  else if (Number.isNaN(rate)) errors.rate = "Enter the rate as a number, like 12.50.";
  else if (rate <= 0) errors.rate = "The hourly rate must be more than £0.";
  else if (rate > HIGH_RATE) warnings.rate = `£${rate.toFixed(2)} an hour is unusually high. Check it's an hourly rate.`;

  const travel = parseMoney(form.travelCost);
  if (travel !== null && Number.isNaN(travel)) errors.travelCost = "Enter the travel cost as a number, like 5.60, or leave it blank.";

  // ZC 175: what actually happened (optional). Both times or neither, and a
  // break shorter than the time worked.
  const aStart = form.actualStart || "";
  const aEnd = form.actualEnd || "";
  if (aStart && !CLOCK.test(aStart)) errors.actualStart = "Enter the time you clocked in, like 09:05.";
  if (aEnd && !CLOCK.test(aEnd)) errors.actualEnd = "Enter the time you clocked out, like 17:10.";
  if (aStart && !aEnd && !errors.actualStart) errors.actualEnd = "Add the time you clocked out too, or clear the clock in time.";
  if (aEnd && !aStart && !errors.actualEnd) errors.actualStart = "Add the time you clocked in too, or clear the clock out time.";
  if (aStart && aEnd && !errors.actualStart && !errors.actualEnd && aStart === aEnd) errors.actualEnd = "Clock out can't be the same as clock in.";
  const brk = String(form.breakMinutes ?? "").trim();
  if (brk) {
    const n = Number(brk);
    if (!/^\d+$/.test(brk)) errors.breakMinutes = "Enter the break in whole minutes, like 30.";
    else {
      const span = aStart && aEnd && !errors.actualStart && !errors.actualEnd ? calcHours(aStart, aEnd) : calcHours(form.start, form.end);
      if (span > 0 && n >= span * 60) errors.breakMinutes = "The break must be shorter than the time worked.";
    }
  }

  if (form.payday) {
    if (!validDate(form.payday)) errors.payday = "That payday isn't a valid date.";
    else if (form.date && validDate(form.date) && form.payday < form.date) warnings.payday = "Payday is before the shift date. Check it's right.";
  }

  return { errors, warnings };
}

/** Fields that live under "More details", in the order they appear. */
export const DETAIL_FIELDS = ["rate", "workAddress", "travelCost", "payday", "actualStart", "actualEnd", "breakMinutes", "notes"];

/** First field with an error, in form order, for focusing. */
export function firstInvalid(errors) {
  return ["employer", "date", "start", "end", "rate", "travelCost", "payday", "actualStart", "actualEnd", "breakMinutes"].find((f) => errors[f]) || null;
}

/** Clean numbers before saving so "£12.50" or "12,50" isn't stored as 0. */
export function normaliseForSave(form) {
  const rate = parseMoney(form.rate);
  const travel = parseMoney(form.travelCost);
  return {
    ...form,
    rate: rate === null || Number.isNaN(rate) ? form.rate : String(rate),
    travelCost: travel === null ? "0" : Number.isNaN(travel) ? form.travelCost : String(travel),
    notes: (form.notes || "").trim(),
    workAddress: (form.workAddress || "").trim(),
  };
}
