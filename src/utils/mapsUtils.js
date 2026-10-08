// Google Maps distance lookup for Zero Contract.
// Uses the Maps JavaScript API (works in browsers with referrer-restricted keys).

const MAPS_KEY = "AIzaSyCsIxK_wXb-8EVhYFfBCDmtCkJZl8rxFws";

let loadPromise = null;

// ---- Auth failures (postcode fix) -----------------------------------------
// When Google rejects the key (for example RefererNotAllowedMapError: the
// site's URL isn't on the key's allowed referrers), it calls
// window.gm_authFailure, stops answering requests (geocoder callbacks never
// fire) and turns every attached Autocomplete input into a disabled box
// reading "Sorry! Something went wrong." with warning icons. We record the
// failure, end any waiting lookups, and put the inputs back to normal so the
// address box keeps working as a plain text field.
let authFailed = false;
const authListeners = new Set();
const attachedInputs = new Set();

/** Did Google reject the Maps key on this page? */
export function mapsAuthFailed() {
  return authFailed;
}

function restoreInput(input) {
  if (!input) return;
  input.classList.remove("gm-err-autocomplete");
  input.disabled = false;
  if (input.dataset.zcPlaceholder !== undefined) input.placeholder = input.dataset.zcPlaceholder;
  input.style.removeProperty("background-image");
  try { window.google?.maps?.event?.clearInstanceListeners(input); } catch { /* nothing attached */ }
}

function onAuthFailure() {
  authFailed = true;
  authListeners.forEach((fn) => fn());
  const restoreAll = () => attachedInputs.forEach(restoreInput);
  restoreAll();
  // Google styles the inputs around the same moment it calls us; repeat once
  // it has finished.
  setTimeout(restoreAll, 0);
  setTimeout(restoreAll, 500);
}

function installAuthHook() {
  if (typeof window === "undefined" || window.__zcMapsAuthHook) return;
  const previous = window.gm_authFailure;
  window.gm_authFailure = () => {
    onAuthFailure();
    if (typeof previous === "function") previous();
  };
  window.__zcMapsAuthHook = true;
}

const unavailable = () => Object.assign(new Error("Address search isn't available right now."), { code: "unavailable" });

/**
 * Wait for a Google callback, but give up when the key is rejected or
 * Google doesn't answer in time, instead of waiting forever.
 */
function guarded(start, ms = 10000) {
  return new Promise((resolve, reject) => {
    if (authFailed) return reject(unavailable());
    let done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); authListeners.delete(onFail); fn(v); };
    const onFail = () => finish(reject, unavailable());
    const timer = setTimeout(() => finish(reject, Object.assign(new Error("Address search timed out."), { code: "unavailable" })), ms);
    authListeners.add(onFail);
    try {
      start((v) => finish(resolve, v));
    } catch {
      finish(reject, unavailable());
    }
  });
}

export function loadMaps() {
  installAuthHook();
  if (authFailed) return Promise.reject(unavailable());
  if (window.google && window.google.maps) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://maps.googleapis.com/maps/api/js?key=" + MAPS_KEY + "&libraries=places";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { loadPromise = null; reject(new Error("Couldn't load Google Maps. Check your connection.")); };
    document.head.appendChild(script);
  });
  return loadPromise;
}

// Looks up the one-way distance between two addresses.
// mode: "driving" or "transit"
export async function getDistance(homeAddress, workAddress, mode) {
  await loadMaps();
  // guarded(): a rejected key used to leave this waiting forever.
  const { response, status } = await guarded((done) => {
    const service = new window.google.maps.DistanceMatrixService();
    service.getDistanceMatrix(
      {
        origins: [homeAddress],
        destinations: [workAddress],
        travelMode:
          mode === "transit"
            ? window.google.maps.TravelMode.TRANSIT
            : mode === "walking"
            ? window.google.maps.TravelMode.WALKING
            : window.google.maps.TravelMode.DRIVING,
      },
      (response, status) => done({ response, status }),
    );
  }).catch(() => { throw new Error("Distance lookup isn't available right now. Enter the cost yourself."); });
  if (status !== "OK") throw new Error("Distance lookup failed (" + status + "). Try again in a moment.");
  const el = response?.rows?.[0]?.elements?.[0];
  if (!el || el.status !== "OK") throw new Error("Couldn't find a route between those addresses. Check the spelling and include the town or postcode.");
  return {
    distanceKm: Math.round((el.distance.value / 1000) * 10) / 10,
    durationText: el.duration.text,
    fare: el.fare ? el.fare.value : null,
  };
}

// Attaches Google's address suggestions dropdown to a text input.
// As the user types, real addresses appear; picking one calls onSelect with it.
// If Google rejects the key, the input is restored and stays a plain text box.
export async function attachAutocomplete(inputEl, onSelect) {
  try {
    await loadMaps();
    if (!inputEl || authFailed || !window.google?.maps?.places?.Autocomplete) return;
    if (inputEl.dataset.zcPlaceholder === undefined) inputEl.dataset.zcPlaceholder = inputEl.placeholder || "";
    attachedInputs.add(inputEl);
    const ac = new window.google.maps.places.Autocomplete(inputEl, {
      fields: ["formatted_address"],
      componentRestrictions: { country: "gb" },
    });
    ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      if (place && typeof place.formatted_address === "string") onSelect(place.formatted_address);
    });
  } catch {
    // If Maps fails to load, the input still works as a normal text box.
  }
}

// Turns a text address into { lat, lng } using Google's geocoder.
// Used as a fallback location for the weather card when the browser
// won't share GPS coordinates.
export async function geocodeAddress(address) {
  await loadMaps();
  const { results, status } = await guarded((done) => new window.google.maps.Geocoder().geocode({ address }, (results, status) => done({ results, status })));
  const loc = results?.[0]?.geometry?.location;
  if (status !== "OK" || !loc) throw new Error("Couldn't locate that address.");
  return { lat: typeof loc.lat === "function" ? loc.lat() : loc.lat, lng: typeof loc.lng === "function" ? loc.lng() : loc.lng };
}

// Postcode lookup (ZC 150, fixed) on the same Google Maps integration and
// key: the Geocoder (already used by the app) and a nearby Places search. No
// other provider. Returns Google's raw results for lib/postcode.js to map:
//   { postcode, geocode: GeocoderResult[], reverse: GeocoderResult[], places: PlaceResult[] }
// Errors carry a code: "not_found" (Google has no such postcode) or
// "unavailable" (key rejected, request failed, timed out or malformed reply).
export async function findAddressesByPostcode(postcode) {
  try {
    await loadMaps();
  } catch {
    throw unavailable();
  }
  const g = window.google?.maps;
  if (!g?.Geocoder) throw unavailable();
  const geocoder = new g.Geocoder();

  const first = await guarded((done) =>
    geocoder.geocode({ address: postcode, componentRestrictions: { country: "GB", postalCode: postcode } }, (results, status) => done({ results, status })),
  );
  if (first?.status === "ZERO_RESULTS") throw Object.assign(new Error("No addresses for that postcode."), { code: "not_found" });
  let geocode = first?.status === "OK" && Array.isArray(first.results) ? first.results : null;
  const geocoderWorks = !!geocode;
  if (!geocode) {
    // The Geocoding API can be switched off on the key (REQUEST_DENIED) while
    // Places still works. Find the postcode through Places instead and shape
    // the answer like a geocoder result so the mapping stays the same.
    geocode = await findPostcodeWithPlaces(g, postcode);
  }

  // Street addresses around the postcode's centre (same Geocoding API).
  const loc = geocode[0]?.geometry?.location;
  const lat = typeof loc?.lat === "function" ? loc.lat() : loc?.lat;
  const lng = typeof loc?.lng === "function" ? loc.lng() : loc?.lng;
  let reverse = [];
  let places = [];
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    if (geocoderWorks) reverse = await guarded((done) => geocoder.geocode({ location: { lat, lng } }, (results, status) => done(status === "OK" && Array.isArray(results) ? results : [])), 8000).catch(() => []);
    if (g.places?.PlacesService) {
      places = await guarded((done) =>
        new g.places.PlacesService(document.createElement("div")).nearbySearch({ location: { lat, lng }, radius: 150 }, (results, status) => done(status === "OK" && Array.isArray(results) ? results : [])),
        8000,
      ).catch(() => []);
    }
  }
  return { postcode, geocode, reverse, places };
}

/**
 * Places fallback for the postcode itself: findPlaceFromQuery returns
 * { formatted_address: "Ann St, Greenock PA15 4RG, UK", types: ["postal_code"], geometry }.
 * ZERO_RESULTS is "not_found"; anything else that fails is "unavailable".
 */
async function findPostcodeWithPlaces(g, postcode) {
  if (!g.places?.PlacesService) throw unavailable();
  const { results, status } = await guarded((done) =>
    new g.places.PlacesService(document.createElement("div")).findPlaceFromQuery(
      { query: postcode, fields: ["formatted_address", "geometry", "name", "place_id", "types"] },
      (results, status) => done({ results, status }),
    ),
  );
  if (status === "ZERO_RESULTS") throw Object.assign(new Error("No addresses for that postcode."), { code: "not_found" });
  if (status !== "OK" || !Array.isArray(results)) throw unavailable();
  return results
    .filter((r) => r && typeof r.formatted_address === "string")
    .map((r) => ({ formatted_address: r.formatted_address, types: Array.isArray(r.types) ? r.types : [], address_components: [], geometry: r.geometry, place_id: r.place_id }));
}

// Travel cost rule lives in lib/finance/travel.js; re-exported so existing
// imports keep working.
export { estimateTravelCost } from "../lib/finance/travel";
