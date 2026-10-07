// Google Maps distance lookup for Zero Contract.
// Uses the Maps JavaScript API (works in browsers with referrer-restricted keys).

const MAPS_KEY = "AIzaSyCsIxK_wXb-8EVhYFfBCDmtCkJZl8rxFws";

let loadPromise = null;

export function loadMaps() {
  if (window.google && window.google.maps) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://maps.googleapis.com/maps/api/js?key=" + MAPS_KEY + "&libraries=places";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Couldn't load Google Maps. Check your connection."));
    document.head.appendChild(script);
  });
  return loadPromise;
}

// Looks up the one-way distance between two addresses.
// mode: "driving" or "transit"
export async function getDistance(homeAddress, workAddress, mode) {
  await loadMaps();
  return new Promise((resolve, reject) => {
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
      (response, status) => {
        if (status !== "OK") {
          reject(new Error("Distance lookup failed (" + status + "). Try again in a moment."));
          return;
        }
        const el = response.rows && response.rows[0] && response.rows[0].elements && response.rows[0].elements[0];
        if (!el || el.status !== "OK") {
          reject(new Error("Couldn't find a route between those addresses. Check the spelling and include the town or postcode."));
          return;
        }
        resolve({
          distanceKm: Math.round((el.distance.value / 1000) * 10) / 10,
          durationText: el.duration.text,
          fare: el.fare ? el.fare.value : null,
        });
      }
    );
  });
}

// Attaches Google's address suggestions dropdown to a text input.
// As the user types, real addresses appear; picking one calls onSelect with it.
export async function attachAutocomplete(inputEl, onSelect) {
  try {
    await loadMaps();
    if (!inputEl || !window.google?.maps?.places?.Autocomplete) return;
    const ac = new window.google.maps.places.Autocomplete(inputEl, {
      fields: ["formatted_address"],
      componentRestrictions: { country: "gb" },
    });
    ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      if (place && place.formatted_address) onSelect(place.formatted_address);
    });
  } catch (err) {
    // If Maps fails to load, the input still works as a normal text box.
  }
}

// Turns a text address into { lat, lng } using Google's geocoder.
// Used as a fallback location for the weather card when the browser
// won't share GPS coordinates.
export async function geocodeAddress(address) {
  await loadMaps();
  return new Promise((resolve, reject) => {
    const geocoder = new window.google.maps.Geocoder();
    geocoder.geocode({ address }, (results, status) => {
      if (status === "OK" && results && results[0]) {
        const loc = results[0].geometry.location;
        resolve({ lat: loc.lat(), lng: loc.lng() });
      } else {
        reject(new Error("Couldn't locate that address."));
      }
    });
  });
}

// ZC 150: postcode lookup on the same Google Maps integration (no new key or
// service). The geocoder confirms the postcode and gives its location and
// street address; a small nearby search lists named premises around it.
// Errors carry a code: "not_found" or "unavailable".
const fail = (code, message) => Object.assign(new Error(message), { code });

export async function findAddressesByPostcode(postcode) {
  try {
    await loadMaps();
  } catch {
    throw fail("unavailable", "Address search isn't available right now.");
  }
  const g = window.google?.maps;
  if (!g?.Geocoder) throw fail("unavailable", "Address search isn't available right now.");

  const area = await new Promise((resolve, reject) => {
    new g.Geocoder().geocode(
      { address: postcode, componentRestrictions: { country: "GB", postalCode: postcode } },
      (results, status) => {
        if (status === "OK" && results?.[0]) {
          const r = results[0];
          const loc = r.geometry.location;
          resolve({ address: r.formatted_address, lat: loc.lat(), lng: loc.lng() });
        } else if (status === "ZERO_RESULTS") {
          reject(fail("not_found", "No addresses found for that postcode."));
        } else {
          reject(fail("unavailable", "Address search isn't available right now."));
        }
      },
    );
  });

  let places = [];
  if (g.places?.PlacesService) {
    places = await new Promise((resolve) => {
      new g.places.PlacesService(document.createElement("div")).nearbySearch(
        { location: { lat: area.lat, lng: area.lng }, radius: 150 },
        (results, status) => {
          if (status !== "OK" || !Array.isArray(results)) return resolve([]);
          resolve(
            results
              .filter((p) => !(p.types || []).some((t) => ["locality", "political", "route", "neighborhood", "postal_code"].includes(t)))
              .map((p) => ({
                placeId: p.place_id,
                name: p.name,
                vicinity: p.vicinity,
                lat: p.geometry?.location?.lat?.() ?? null,
                lng: p.geometry?.location?.lng?.() ?? null,
              })),
          );
        },
      );
    });
  }
  return { postcode, area, places };
}

// Travel cost rule lives in lib/finance/travel.js; re-exported so existing
// imports keep working.
export { estimateTravelCost } from "../lib/finance/travel";
