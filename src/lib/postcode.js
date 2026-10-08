// UK postcode lookup helpers (ZC 150). Pure functions: format checks and
// turning lookup results into address choices. The lookup itself uses the
// existing Google Maps integration (utils/mapsUtils.js findAddressesByPostcode).

// Outward code (area, district, optional sub district) then inward code
// (sector digit and two unit letters). GIR 0AA is the one historic special.
const POSTCODE_RE = /^(GIR 0AA|[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2})$/;
const MAX_OPTIONS = 10;

/** "g11xx", " G1  1xx " → "G1 1XX". Returns "" when there's nothing usable. */
export function normalisePostcode(input) {
  const compact = String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length < 5 || compact.length > 7) return compact;
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

/** Whether the text is a full UK postcode, in any spacing or case. */
export function isValidPostcode(input) {
  return POSTCODE_RE.test(normalisePostcode(input));
}

/** A clear message for the postcode box, or null when it is fine. */
export function postcodeError(input) {
  if (!String(input || "").trim()) return "Enter a postcode, like G1 1XX.";
  if (!isValidPostcode(input)) return "That doesn't look like a full UK postcode. Check it, like G1 1XX.";
  return null;
}

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const stripCountry = (s) => clean(s).replace(/,?\s*(UK|United Kingdom)$/i, "");

/** An address as people read it: Google's trailing ", UK" removed, nothing else. */
export const displayAddress = stripCountry;

/** Make sure an address ends with its postcode, without repeating it. */
export function withPostcode(address, postcode) {
  const a = stripCountry(address);
  const pc = normalisePostcode(postcode);
  if (!pc) return a;
  if (a.toUpperCase().replace(/\s/g, "").includes(pc.replace(/\s/g, ""))) return a;
  return a ? `${a}, ${pc}` : pc;
}

const compact = (pc) => String(pc || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const coord = (v) => (typeof v === "function" ? v() : v);
const PC_IN_TEXT = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i;

/** The postcode Google attached to a geocoder result, or "". */
function postcodeOfResult(r) {
  const comps = Array.isArray(r?.address_components) ? r.address_components : [];
  const pc = comps.find((c) => Array.isArray(c?.types) && c.types.includes("postal_code") && typeof c.long_name === "string");
  if (pc) return normalisePostcode(pc.long_name);
  const m = typeof r?.formatted_address === "string" ? r.formatted_address.match(PC_IN_TEXT) : null;
  return m ? normalisePostcode(m[1]) : "";
}

/**
 * Google Geocoder results → addresses in this postcode. Google returns an
 * array of result objects ({ formatted_address, address_components, types,
 * geometry: { location: LatLng } }), never a string, and for an unknown
 * postcode it can return a nearby town instead, so every result is checked
 * against the postcode asked for. Unusable entries are skipped.
 * Throws { code: "malformed" } when the reply isn't an array at all.
 * Each address: { address, lat, lng, types }.
 */
export function mapGeocodeResults(results, postcode) {
  if (!Array.isArray(results)) throw Object.assign(new Error("Unexpected geocoder reply."), { code: "malformed" });
  const want = compact(postcode);
  const out = [];
  for (const r of results) {
    if (!r || typeof r !== "object" || typeof r.formatted_address !== "string" || !r.formatted_address.trim()) continue;
    if (compact(postcodeOfResult(r)) !== want) continue;
    const loc = r.geometry?.location;
    out.push({
      address: stripCountry(r.formatted_address),
      lat: num(coord(loc?.lat)),
      lng: num(coord(loc?.lng)),
      types: Array.isArray(r.types) ? r.types.filter((t) => typeof t === "string") : [],
    });
  }
  return out;
}

const STREET_TYPES = ["street_address", "premise", "subpremise"];
const AREA_TYPES = ["locality", "political", "route", "neighborhood", "postal_code", "postal_town", "sublocality"];

/**
 * Address choices from a lookup (utils/mapsUtils.js findAddressesByPostcode):
 * { postcode, geocode: GeocoderResult[], reverse: GeocoderResult[], places: PlaceResult[] }.
 * Order: named premises, then street addresses in the postcode, then the
 * postcode's own address as a fallback. Deduplicated, at most 10.
 * Each choice: { id, title, detail, name, address, postcode, lat, lng, placeId, isArea? }.
 * Throws { code: "malformed" } for a reply that isn't the expected shape.
 */
export function addressOptions(result) {
  if (!result || typeof result !== "object") throw Object.assign(new Error("Unexpected lookup reply."), { code: "malformed" });
  const pc = normalisePostcode(result.postcode);
  const out = [];
  const seen = new Set();
  const push = (o) => {
    if (!o.address) return;
    const k = o.address.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(o);
  };
  const area = mapGeocodeResults(result.geocode, pc)[0] || null;

  for (const p of Array.isArray(result.places) ? result.places : []) {
    if (!p || typeof p !== "object") continue;
    // Areas (the town, the street, the postcode itself) aren't workplaces.
    if (Array.isArray(p.types) && p.types.some((t) => AREA_TYPES.includes(t))) continue;
    const name = clean(typeof p.name === "string" ? p.name : "");
    // Google's full address when the reply has one (formatted_address), else
    // the nearby search's street address (vicinity). Only ", UK" is removed.
    const vicinity = stripCountry(typeof p.formatted_address === "string" && p.formatted_address.trim() ? p.formatted_address : typeof p.vicinity === "string" ? p.vicinity : "");
    // No street (Google gives just "United Kingdom" for some listings, such
    // as holiday lets): not an address anyone can travel to.
    if (!vicinity) continue;
    const street = vicinity && !vicinity.toLowerCase().startsWith(name.toLowerCase()) ? vicinity : vicinity.slice(name.length).replace(/^,\s*/, "");
    const address = withPostcode([name, street].filter(Boolean).join(", "), pc);
    const loc = p.geometry?.location;
    push({ id: typeof p.place_id === "string" ? p.place_id : address, title: name || vicinity, detail: withPostcode(street, pc), name, address, postcode: pc, lat: num(coord(loc?.lat)), lng: num(coord(loc?.lng)), placeId: typeof p.place_id === "string" ? p.place_id : null });
  }

  const streets = Array.isArray(result.reverse) ? mapGeocodeResults(result.reverse, pc).filter((a) => a.types.some((t) => STREET_TYPES.includes(t))) : [];
  for (const a of streets) {
    const address = withPostcode(a.address, pc);
    push({ id: `street:${address}`, title: address, detail: "", name: "", address, postcode: pc, lat: a.lat, lng: a.lng, placeId: null });
  }

  if (area) {
    const address = withPostcode(area.address, pc);
    push({ id: `area:${pc}`, title: address, detail: "Add the house or building number if you need it.", name: "", address, postcode: pc, lat: area.lat, lng: area.lng, placeId: null, isArea: true });
  }
  return out.slice(0, MAX_OPTIONS);
}

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.round(Number(v) * 1e6) / 1e6 : null);

/**
 * Run a postcode search and describe the result for the UI. Never throws.
 * Returns { postcode, fieldError, status, options, message } where status is
 * "invalid" | "results" | "empty" | "error".
 */
export const NO_ADDRESS_MESSAGE = "We couldn't find an address for that postcode.";
export const LOOKUP_FAILED_MESSAGE = "We couldn't find that postcode. Try again or enter the address manually.";

export async function searchPostcode(input, lookup) {
  const fieldError = postcodeError(input);
  if (fieldError) return { postcode: String(input || "").trim(), fieldError, status: "invalid", options: [], message: "" };
  const pc = normalisePostcode(input);
  const none = { postcode: pc, fieldError: "", status: "empty", options: [], message: NO_ADDRESS_MESSAGE };
  const failed = { postcode: pc, fieldError: "", status: "error", options: [], message: LOOKUP_FAILED_MESSAGE };
  let reply;
  try {
    reply = await lookup(pc);
  } catch (e) {
    return e?.code === "not_found" ? none : failed;
  }
  try {
    const options = addressOptions(reply);
    return options.length ? { postcode: pc, fieldError: "", status: "results", options, message: "" } : none;
  } catch {
    return failed; // malformed reply: never shown to the user
  }
}
