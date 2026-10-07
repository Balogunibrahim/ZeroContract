// Shift reads and writes (ZC 011). The only place the app talks to the
// `shifts` table. Every function takes the Supabase client (so it can be
// tested with a stand in) and returns { error } (a message for the user, or
// null) instead of throwing, so callers can show what went wrong. Row level
// security keeps every query to the signed in user's own shifts (ZC 110).
import { calcHours } from "../lib/finance/shifts";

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
  };
}

/**
 * The shift form as a database row. Hours come from the finance engine
 * (calcHours), exactly as before; nothing is calculated here.
 */
export function shiftToRow(form, userId) {
  return {
    user_id: userId,
    date: form.date,
    start_time: form.start,
    end_time: form.end,
    hours: calcHours(form.start, form.end),
    rate: parseFloat(form.rate) || 0,
    payday: form.payday || null,
    paid: !!form.paid,
    notes: form.notes,
    travel_cost: parseFloat(form.travelCost) || 0,
    work_address: form.workAddress ? form.workAddress.trim() : null,
    distance_km: form.distanceKm || null,
    employer: form.employer ? form.employer.trim() : null,
    travel_mode: form.travelMode || null,
  };
}

// `error` is always a plain message for the user ("Couldn't …"); `cause`
// keeps the technical detail from Supabase or the network for logging.
async function run(fn, friendly) {
  try {
    const { data, error } = (await fn()) || {};
    return error ? { data: null, error: friendly, cause: error.message || null } : { data, error: null, cause: null };
  } catch (e) {
    return { data: null, error: friendly, cause: e?.message || null };
  }
}

/** All of the user's shifts, oldest first. { shifts, rows, error } */
export async function listShifts(supabase) {
  const { data, error, cause } = await run(() => supabase.from(TABLE).select("*").order("date", { ascending: true }), `Couldn't load your shifts. ${NETWORK}`);
  if (error) return { shifts: null, rows: null, error, cause };
  const rows = data || [];
  return { shifts: rows.map(rowToShift), rows, error: null };
}

/** Add a shift from the form. { row, error } */
export async function createShift(supabase, userId, form) {
  const row = shiftToRow(form, userId);
  const { error, cause } = await run(() => supabase.from(TABLE).insert(row), `Couldn't save your shift. ${NETWORK}`);
  return { row, error, cause };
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
