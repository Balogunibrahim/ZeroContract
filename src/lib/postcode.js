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

/** Make sure an address ends with its postcode, without repeating it. */
export function withPostcode(address, postcode) {
  const a = stripCountry(address);
  const pc = normalisePostcode(postcode);
  if (!pc) return a;
  if (a.toUpperCase().replace(/\s/g, "").includes(pc.replace(/\s/g, ""))) return a;
  return a ? `${a}, ${pc}` : pc;
}

/**
 * Address choices from a lookup. `result` is
 * { postcode, area: { address, lat, lng } | null, places: [{ placeId, name, vicinity, lat, lng }] }.
 * Named premises first, then the postcode's own street address, deduplicated.
 * Each choice: { id, title, detail, name, address, postcode, lat, lng, placeId }.
 */
export function addressOptions(result) {
  const pc = normalisePostcode(result?.postcode);
  const out = [];
  const seen = new Set();
  const push = (o) => {
    const k = o.address.toLowerCase();
    if (!o.address || seen.has(k)) return;
    seen.add(k);
    out.push(o);
  };
  for (const p of result?.places || []) {
    const name = clean(p.name);
    const vicinity = stripCountry(p.vicinity);
    if (!name && !vicinity) continue;
    const street = vicinity && !vicinity.toLowerCase().startsWith(name.toLowerCase()) ? vicinity : vicinity.slice(name.length).replace(/^,\s*/, "");
    const address = withPostcode([name, street].filter(Boolean).join(", "), pc);
    push({ id: p.placeId || address, title: name || vicinity, detail: withPostcode(street, pc), name, address, postcode: pc, lat: num(p.lat), lng: num(p.lng), placeId: p.placeId || null });
  }
  if (result?.area?.address) {
    const address = withPostcode(result.area.address, pc);
    push({ id: `area:${pc}`, title: address, detail: "Street address. Add the house or building number if you need it.", name: "", address, postcode: pc, lat: num(result.area.lat), lng: num(result.area.lng), placeId: null, isArea: true });
  }
  return out.slice(0, MAX_OPTIONS);
}

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.round(Number(v) * 1e6) / 1e6 : null);

/**
 * Run a postcode search and describe the result for the UI. Never throws.
 * Returns { postcode, fieldError, status, options, message } where status is
 * "invalid" | "results" | "empty" | "error".
 */
export async function searchPostcode(input, lookup) {
  const fieldError = postcodeError(input);
  if (fieldError) return { postcode: String(input || ""), fieldError, status: "invalid", options: [], message: "" };
  const pc = normalisePostcode(input);
  const none = { postcode: pc, fieldError: "", status: "empty", options: [], message: `No addresses found for ${pc}. Check the postcode, or enter the address manually.` };
  try {
    const options = addressOptions(await lookup(pc));
    return options.length ? { postcode: pc, fieldError: "", status: "results", options, message: "" } : none;
  } catch (e) {
    if (e?.code === "not_found") return none;
    return { postcode: pc, fieldError: "", status: "error", options: [], message: "Address search isn't available right now. Enter the address manually." };
  }
}
