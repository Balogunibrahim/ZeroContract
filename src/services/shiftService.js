// Shift reads and writes (ZC 011). The only place the app talks to the
// `shifts` table. Every function takes the Supabase client (so it can be
// tested with a stand in) and returns { error } (a message for the user, or
// null) instead of throwing, so callers can show what went wrong. Row level
// security keeps every query to the signed in user's own shifts (ZC 110).
import { paidHours, breakMinutesOf } from "../lib/finance/timesheet";

const TABLE = "shifts";
const NETWORK = "Check your connection and try again.";

/** A database row as the app's shift object. */
export function rowToShift(s) {
  return {
    id: s.id,
    date: s.date,
    start: s.start_time?.slice(0, 5),
    end: s.end_time?.slice(0, 5),
    hours: Number(s.hours),
    rate: Number(s.rate),
    payday: s.payday,
    paid: s.paid,
    notes: s.notes || "",
    travelCost: Number(s.travel_cost || 0),
    workAddress: s.work_address || "",
    distanceKm: s.distance_km ? Number(s.distance_km) : null,
    employer: s.employer || "",
    travelMode: s.travel_mode || null,
    // ZC 180: what actually happened (null when not recorded).
    actualStart: s.actual_start_time ? s.actual_start_time.slice(0, 5) : null,
    actualEnd: s.actual_end_time ? s.actual_end_time.slice(0, 5) : null,
    breakMinutes: s.break_minutes === null || s.break_minutes === undefined ? null : Number(s.break_minutes),
  };
}

/**
 * Whether the form carries timesheet details to save (ZC 180). Kept out of
 * the row otherwise, so saving a shift without them sends exactly the same
 * columns as before.
 */
function hasTimesheetFields(form) {
  return !!(form.actualStart || form.actualEnd || breakMinutesOf(form.breakMinutes) || form.hadTimesheet);
}

/**
 * The shift form as a database row. Hours come from the finance engine
 * (paidHours); nothing is calculated here.
 */
export function shiftToRow(form, userId) {
  return {
    user_id: userId,
    date: form.date,
    start_time: form.start,
    end_time: form.end,
    // Paid hours (lib/finance/timesheet.js paidHours): scheduled time as
    // before, or actual time, less any break, when those are recorded.
    hours: paidHours(form),
    rate: parseFloat(form.rate) || 0,
    payday: form.payday || null,
    paid: !!form.paid,
    notes: form.notes,
    travel_cost: parseFloat(form.travelCost) || 0,
    work_address: form.workAddress ? form.workAddress.trim() : null,
    distance_km: form.distanceKm || null,
    employer: form.employer ? form.employer.trim() : null,
    travel_mode: form.travelMode || null,
    ...(hasTimesheetFields(form)
      ? {
          actual_start_time: form.actualStart && form.actualEnd ? form.actualStart : null,
          actual_end_time: form.actualStart && form.actualEnd ? form.actualEnd : null,
          break_minutes: breakMinutesOf(form.breakMinutes) || null,
        }
      : {}),
  };
}

// `error` is always a plain message for the user ("Couldn't …"); `cause`
// keeps the technical detail from Supabase or the network for logging.
async function run(fn, friendly) {
  try {
    const { data, error } = (await fn()) || {};
    return error ? { data: null, error: friendly, cause: error.message || null, code: error.code || null } : { data, error: null, cause: null, code: null };
  } catch (e) {
    // A thrown error means the request never completed (offline, DNS, CORS).
    return { data: null, error: friendly, cause: e?.message || null, code: null, network: true };
  }
}

/** All of the user's shifts, oldest first. { shifts, rows, error } */
export async function listShifts(supabase) {
  const { data, error, cause } = await run(() => supabase.from(TABLE).select("*").order("date", { ascending: true }), `Couldn't load your shifts. ${NETWORK}`);
  if (error) return { shifts: null, rows: null, error, cause };
  const rows = data || [];
  return { shifts: rows.map(rowToShift), rows, error: null };
}

/**
 * Add a shift from the form. { row, error, cause, code, network }
 * `id` (ZC 121): a client generated uuid, so a retried save can't create a
 * second copy; a repeat insert fails with code 23505 (already saved).
 * Plain insert, never upsert, so an existing shift is never overwritten.
 */
export async function createShift(supabase, userId, form, id) {
  const row = id ? { id, ...shiftToRow(form, userId) } : shiftToRow(form, userId);
  const { error, cause, code, network } = await run(() => supabase.from(TABLE).insert(row), `Couldn't save your shift. ${NETWORK}`);
  return { row, error, cause, code, network: !!network };
}

/** Postgres unique violation: the row with this id already exists. */
export const ALREADY_SAVED = "23505";

/** Did this failure come from the connection rather than the server refusing it? */
export function isNetworkFailure(result) {
  if (!result?.error) return false;
  if (result.network) return true;
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(result.cause || "");
}

/** Save changes to a shift from the form. { row, error } */
export async function updateShift(supabase, userId, id, form) {
  const row = shiftToRow(form, userId);
  const { error, cause } = await run(() => supabase.from(TABLE).update(row).eq("id", id), `Couldn't save your shift. ${NETWORK}`);
  return { row, error, cause };
}

export async function deleteShift(supabase, id) {
  const { error, cause } = await run(() => supabase.from(TABLE).delete().eq("id", id), `Couldn't delete that shift. ${NETWORK}`);
  return { error, cause };
}

/** Mark several shifts paid in one update (payslip match, ZC 082). */
export async function markShiftsPaid(supabase, ids) {
  if (!ids?.length) return { error: null, cause: null };
  const { error, cause } = await run(() => supabase.from(TABLE).update({ paid: true }).in("id", ids), `Couldn't mark those shifts as paid. ${NETWORK}`);
  return { error, cause };
}

export async function setShiftPaid(supabase, id, paid) {
  const { error, cause } = await run(() => supabase.from(TABLE).update({ paid: !!paid }).eq("id", id), `Couldn't update that shift. ${NETWORK}`);
  return { error, cause };
}
