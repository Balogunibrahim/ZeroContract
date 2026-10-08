// @vitest-environment happy-dom
// The real failure on www.zerocontract.io (8 Oct 2026): Google rejects the
// Maps key for the site (RefererNotAllowedMapError). Google then calls
// window.gm_authFailure, never calls the geocoder back, and turns every
// input with a Places Autocomplete into a disabled box whose placeholder is
// "Sorry! Something went wrong." with a repeating warning icon. These tests
// recreate that with a stand in for google.maps.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { postcodeResult, streetResult, placeResult } from "./fixtures/google.js";

let maps;
async function load() {
  vi.resetModules();
  delete window.__zcMapsAuthHook;
  delete window.gm_authFailure;
  return import("../../src/utils/mapsUtils.js");
}

/** Stand in for google.maps. `geocode(request)` returns [results, status], or undefined to never call back. */
function fakeGoogle({ geocode, nearby = () => [[], "ZERO_RESULTS"], findPlace } = {}) {
  const calls = { geocode: [], nearby: [], findPlace: [] };
  window.google = {
    maps: {
      Geocoder: class { geocode(req, cb) { calls.geocode.push(req); const r = geocode?.(req); if (r) setTimeout(() => cb(...r), 0); } },
      places: {
        PlacesService: class {
          nearbySearch(req, cb) { calls.nearby.push(req); const r = nearby(req); if (r) setTimeout(() => cb(...r), 0); }
          findPlaceFromQuery(req, cb) { calls.findPlace.push(req); const r = findPlace?.(req); if (r) setTimeout(() => cb(...r), 0); }
        },
        Autocomplete: class { constructor(input) { this.input = input; } addListener() {} getPlace() { return {}; } },
      },
      event: { clearInstanceListeners: vi.fn() },
    },
  };
  return calls;
}

/** What Google does to an Autocomplete input when the key is rejected. */
function googleDefaces(input) {
  input.classList.add("pac-target-input", "gm-err-autocomplete");
  input.disabled = true;
  input.placeholder = "Sorry! Something went wrong.";
  input.style.backgroundImage = 'url("https://maps.gstatic.com/mapfiles/api-3/images/icon_error.png")';
}

beforeEach(() => { delete window.google; });

describe("Google rejects the key (RefererNotAllowedMapError)", () => {
  it("the address box is put back: enabled, our placeholder, no warning icons", async () => {
    maps = await load();
    fakeGoogle();
    const input = document.createElement("input");
    input.placeholder = "Select an address";
    document.body.appendChild(input);
    await maps.attachAutocomplete(input, () => {});
    googleDefaces(input);
    window.gm_authFailure();
    await new Promise((r) => setTimeout(r, 600));
    expect(input.disabled).toBe(false);
    expect(input.placeholder).toBe("Select an address");
    expect(input.classList.contains("gm-err-autocomplete")).toBe(false);
    expect(input.style.backgroundImage).toBe("");
    expect(maps.mapsAuthFailed()).toBe(true);
  });

  it("a lookup waiting on Google ends with 'unavailable' instead of spinning forever", async () => {
    maps = await load();
    fakeGoogle({ geocode: () => undefined }); // Google never answers once the key is rejected
    const p = maps.findAddressesByPostcode("PA15 4RG");
    await new Promise((r) => setTimeout(r, 0));
    window.gm_authFailure();
    await expect(p).rejects.toMatchObject({ code: "unavailable" });
  });

  it("after a rejection, later lookups fail fast without calling Google", async () => {
    maps = await load();
    const calls = fakeGoogle({ geocode: () => undefined });
    await maps.loadMaps(); // installs the hook, as loading the script does
    window.gm_authFailure();
    await expect(maps.findAddressesByPostcode("PA15 4RG")).rejects.toMatchObject({ code: "unavailable" });
    expect(calls.geocode).toHaveLength(0);
  });

  it("an existing gm_authFailure handler still runs", async () => {
    const other = vi.fn();
    vi.resetModules();
    delete window.__zcMapsAuthHook;
    window.gm_authFailure = other;
    maps = await import("../../src/utils/mapsUtils.js");
    fakeGoogle();
    await maps.loadMaps();
    window.gm_authFailure();
    expect(other).toHaveBeenCalled();
  });
});

describe("Google's reply is passed through unchanged for mapping", () => {
  it("returns the geocoder and Places arrays as Google gave them", async () => {
    maps = await load();
    const pc = "KA1 1AA";
    const calls = fakeGoogle({
      geocode: (req) => (req.address ? [[postcodeResult(pc, "Kilmarnock")], "OK"] : [[streetResult("4", "King St", "Kilmarnock", pc)], "OK"]),
      nearby: () => [[placeResult("Shop", "4 King St, Kilmarnock", "p1")], "OK"],
    });
    const r = await maps.findAddressesByPostcode(pc);
    expect(calls.geocode[0]).toEqual({ address: pc, componentRestrictions: { country: "GB", postalCode: pc } });
    expect(calls.geocode[1]).toEqual({ location: { lat: 55.94, lng: -4.76 } });
    expect(r.postcode).toBe(pc);
    expect(r.geocode[0].formatted_address).toBe(`Kilmarnock ${pc}, UK`);
    expect(r.reverse[0].types).toEqual(["street_address"]);
    expect(r.places[0].place_id).toBe("p1");
  });

  it("ZERO_RESULTS is 'not_found'; any other status is 'unavailable'", async () => {
    maps = await load();
    fakeGoogle({ geocode: () => [null, "ZERO_RESULTS"] });
    await expect(maps.findAddressesByPostcode("ZZ9 9ZZ")).rejects.toMatchObject({ code: "not_found" });
    maps = await load();
    fakeGoogle({ geocode: () => [null, "REQUEST_DENIED"] });
    await expect(maps.findAddressesByPostcode("ZZ9 9ZZ")).rejects.toMatchObject({ code: "unavailable" });
  });

  it("a malformed reply (results not an array) is 'unavailable'", async () => {
    maps = await load();
    fakeGoogle({ geocode: () => ["Sorry! Something went wrong.", "OK"] });
    await expect(maps.findAddressesByPostcode("PA15 4RG")).rejects.toMatchObject({ code: "unavailable" });
  });

  it("no answer at all times out as 'unavailable'", async () => {
    maps = await load();
    fakeGoogle({ geocode: () => undefined });
    vi.useFakeTimers();
    try {
      const p = maps.findAddressesByPostcode("PA15 4RG");
      const check = expect(p).rejects.toMatchObject({ code: "unavailable" });
      await vi.advanceTimersByTimeAsync(10001);
      await check;
    } finally {
      vi.useRealTimers();
    }
  });
});

// Live on www.zerocontract.io (8 Oct 2026, after the referrer was allowed):
// the Geocoder answers REQUEST_DENIED ("This API is not activated on your API
// project") while Places works. The postcode is then found through Places.
describe("Geocoding API switched off: Places fallback", () => {
  const denied = () => [null, "REQUEST_DENIED"];
  const placesPostcode = (pc) => ({ formatted_address: `Ann St, Greenock ${pc}, UK`, name: pc, types: ["postal_code"], place_id: "pc1", geometry: { location: { lat: () => 55.946, lng: () => -4.761 } } });

  it("finds the postcode with findPlaceFromQuery and lists nearby premises", async () => {
    maps = await load();
    const pc = "KA1 1AA";
    const calls = fakeGoogle({
      geocode: denied,
      findPlace: () => [[placesPostcode(pc)], "OK"],
      nearby: () => [[placeResult("Shop", "4 King St, Kilmarnock", "p1")], "OK"],
    });
    const r = await maps.findAddressesByPostcode(pc);
    expect(calls.findPlace[0]).toMatchObject({ query: pc });
    expect(calls.geocode).toHaveLength(1); // no reverse geocode once denied
    expect(calls.nearby[0]).toMatchObject({ location: { lat: 55.946, lng: -4.761 }, radius: 150 });
    expect(r.geocode[0].formatted_address).toBe(`Ann St, Greenock ${pc}, UK`);
    expect(r.reverse).toEqual([]);
    expect(r.places[0].place_id).toBe("p1");
    const { addressOptions } = await import("../../src/lib/postcode.js");
    expect(addressOptions(r).map((o) => o.address)).toEqual([`Shop, 4 King St, Kilmarnock, ${pc}`, `Ann St, Greenock ${pc}`]);
  });

  it("Places has nothing: 'not_found'", async () => {
    maps = await load();
    fakeGoogle({ geocode: denied, findPlace: () => [null, "ZERO_RESULTS"] });
    await expect(maps.findAddressesByPostcode("ZZ9 9ZZ")).rejects.toMatchObject({ code: "not_found" });
  });

  it("Places fails too: 'unavailable'", async () => {
    maps = await load();
    fakeGoogle({ geocode: denied, findPlace: () => [null, "REQUEST_DENIED"] });
    await expect(maps.findAddressesByPostcode("PA15 4RG")).rejects.toMatchObject({ code: "unavailable" });
  });
});
