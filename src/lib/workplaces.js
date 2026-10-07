// Saved workplaces (ZC 150). Stored in profiles.settings.workplaces as
// [{ id, name, address, postcode, lat, lng }], saved through the existing
// settings route, so no database change. Shifts still store the address as
// text in work_address, exactly as before, so travel works unchanged.
import { normalisePostcode } from "./postcode";

export const MAX_WORKPLACES = 20;
const key = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
const newId = () => ((typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `wp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
const coord = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The saved list, tolerating missing or malformed settings. */
export function workplacesFrom(settings) {
  const list = Array.isArray(settings?.workplaces) ? settings.workplaces : [];
  return list
    .filter((w) => w && typeof w === "object" && key(w.name) && key(w.address))
    .map((w) => ({
      id: String(w.id || key(w.name)),
      name: String(w.name).trim(),
      address: String(w.address).trim(),
      postcode: w.postcode ? normalisePostcode(w.postcode) : "",
      lat: coord(w.lat),
      lng: coord(w.lng),
    }));
}

/**
 * Add a workplace. Returns { list, workplace } or { error }.
 * Names are unique (case insensitive); the same address can't be saved twice.
 */
export function addWorkplace(list, input) {
  const name = String(input?.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const address = String(input?.address || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!name) return { error: "Give the workplace a name, like Tesco Glasgow." };
  if (!address) return { error: "Find or type the workplace address first." };
  const current = list || [];
  if (current.length >= MAX_WORKPLACES) return { error: `You can save up to ${MAX_WORKPLACES} workplaces. Remove one first.` };
  if (current.some((w) => key(w.name) === key(name))) return { error: "You already have a workplace with that name." };
  const same = current.find((w) => key(w.address) === key(address));
  if (same) return { error: `That address is already saved as ${same.name}.` };
  const workplace = {
    id: newId(),
    name,
    address,
    postcode: input?.postcode ? normalisePostcode(input.postcode) : "",
    lat: coord(input?.lat),
    lng: coord(input?.lng),
  };
  return { list: [...current, workplace], workplace };
}

export function removeWorkplace(list, id) {
  return (list || []).filter((w) => w.id !== id);
}

/** The saved workplace with this address, or null. */
export function workplaceForAddress(list, address) {
  const k = key(address);
  if (!k) return null;
  return (list || []).find((w) => key(w.address) === k) || null;
}

/** Travel from the most recent shift at this address, if any. */
export function travelForAddress(address, shifts) {
  const k = key(address);
  if (!k) return null;
  const last = [...(shifts || [])]
    .filter((s) => key(s.workAddress) === k)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
  if (!last) return null;
  return {
    travelMode: last.travelMode || "driving",
    travelCost: Number(last.travelCost) > 0 ? String(Number(last.travelCost)) : "0",
    distanceKm: last.distanceKm || null,
  };
}

/**
 * Put a workplace on the shift form. Travel comes from the last shift there;
 * otherwise travel from a different address is cleared so it can't carry
 * over. Fields the user changed by hand (`touched`) are left alone.
 */
export function applyWorkplace(form, workplace, { shifts = [], touched = new Set() } = {}) {
  const next = { ...form, workAddress: workplace.address };
  if (key(form.workAddress) === key(workplace.address)) return next;
  const travel = travelForAddress(workplace.address, shifts) || { travelCost: "0", distanceKm: null };
  for (const [f, v] of Object.entries(travel)) if (!touched.has(f)) next[f] = v;
  return next;
}
