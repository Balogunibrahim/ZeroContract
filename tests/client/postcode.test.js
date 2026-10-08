// ZC 150: UK postcode validation and lookup results.
import { describe, it, expect, vi } from "vitest";
import { normalisePostcode, isValidPostcode, postcodeError, withPostcode, addressOptions, searchPostcode } from "../../src/lib/postcode.js";
import { geocoderResult, placeResult } from "./fixtures/google.js";

// The real shapes Google returns (see fixtures/google.js).
const RESULT = {
  postcode: "G1 1XX",
  geocode: [geocoderResult({ formatted: "Buchanan St, Glasgow G1 1XX, UK", types: ["postal_code"], parts: [["G1 1XX", "postal_code"]], lat: 55.8612345678, lng: -4.2512345678 })],
  reverse: [],
  places: [
    placeResult("Tesco Express", "12 Buchanan St, Glasgow", "p1", 55.861, -4.251),
    placeResult("Care Home Glasgow", "30 Buchanan St, Glasgow", "p2", 55.862, -4.252),
    placeResult("Restaurant ABC", "Restaurant ABC, 5 Buchanan St, Glasgow", "p3", 55.863, -4.253),
  ],
};

describe("1. valid UK postcodes", () => {
  it.each(["G1 1XX", "PA15 1AB", "EH1 1YZ", "SW1A 1AA", "M1 1AE", "B33 8TH", "CR2 6XH", "DN55 1PT", "W1A 0AX", "EC1A 1BB", "GIR 0AA"])("%s is valid", (pc) => {
    expect(isValidPostcode(pc)).toBe(true);
    expect(postcodeError(pc)).toBeNull();
  });
});

describe("2. invalid postcodes", () => {
  it.each(["", "   ", "G1", "G11", "12345", "G1 1X", "G1 11X", "GG1 1XXX", "Q1A 1AA1", "hello", "G1-1XX!!X"])("%j is rejected with a clear message", (pc) => {
    expect(isValidPostcode(pc)).toBe(false);
    expect(postcodeError(pc)).toMatch(/postcode/i);
  });

  it("an empty box asks for a postcode", () => {
    expect(postcodeError("")).toBe("Enter a postcode, like G1 1XX.");
  });
});

describe("3. spacing and capitalisation", () => {
  it.each([
    ["g11xx", "G1 1XX"],
    [" g1 1xx ", "G1 1XX"],
    ["G1    1XX", "G1 1XX"],
    ["pa151ab", "PA15 1AB"],
    ["sw1a1aa", "SW1A 1AA"],
    ["Eh1-1yz", "EH1 1YZ"],
  ])("%j becomes %s and is valid", (input, out) => {
    expect(normalisePostcode(input)).toBe(out);
    expect(isValidPostcode(input)).toBe(true);
  });
});

describe("4. no address found", () => {
  it("an empty lookup result says nothing was found and offers manual entry", async () => {
    const r = await searchPostcode("g1 1xx", async () => ({ postcode: "G1 1XX", geocode: [], reverse: [], places: [] }));
    expect(r.status).toBe("empty");
    expect(r.message).toBe("We couldn't find an address for that postcode.");
  });

  it("a not_found error is treated the same way", async () => {
    const r = await searchPostcode("G1 1XX", async () => { throw Object.assign(new Error("x"), { code: "not_found" }); });
    expect(r.status).toBe("empty");
  });

  it("an unavailable lookup gives a manual entry message, never a crash", async () => {
    const r = await searchPostcode("G1 1XX", async () => { throw new Error("network"); });
    expect(r.status).toBe("error");
    expect(r.message).toBe("We couldn't find that postcode. Try again or enter the address manually.");
  });

  it("an invalid postcode never calls the lookup", async () => {
    const lookup = vi.fn();
    const r = await searchPostcode("G1", lookup);
    expect(r.status).toBe("invalid");
    expect(r.fieldError).toMatch(/full UK postcode/);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("the lookup receives the tidied postcode", async () => {
    const lookup = vi.fn(async () => RESULT);
    await searchPostcode(" g11xx ", lookup);
    expect(lookup).toHaveBeenCalledWith("G1 1XX");
  });
});

describe("5. multiple results", () => {
  const options = addressOptions(RESULT);

  it("lists named premises first, then the postcode's street address", () => {
    expect(options.map((o) => o.title)).toEqual(["Tesco Express", "Care Home Glasgow", "Restaurant ABC", "Buchanan St, Glasgow G1 1XX"]);
    expect(options[3].isArea).toBe(true);
    expect(options[3].detail).toMatch(/house or building number/);
  });

  it("every address ends with the postcode once, without the country", () => {
    for (const o of options) {
      expect(o.address.match(/G1 1XX/g)).toHaveLength(1);
      expect(o.address).not.toMatch(/UK$/);
    }
  });

  it("doesn't repeat a name the vicinity already starts with", () => {
    expect(options[2].address).toBe("Restaurant ABC, 5 Buchanan St, Glasgow, G1 1XX");
  });

  it("removes duplicates and caps the list at 10", () => {
    const many = { ...RESULT, places: [...Array(15)].map((_, i) => placeResult(`Shop ${i % 12}`, "1 High St, Glasgow", `p${i}`)) };
    const out = addressOptions(many);
    expect(out.length).toBe(10);
    expect(new Set(out.map((o) => o.address)).size).toBe(10);
  });

  it("search returns the results status with the options", async () => {
    const r = await searchPostcode("G1 1XX", async () => RESULT);
    expect(r.status).toBe("results");
    expect(r.options).toHaveLength(4);
  });
});

describe("6 and 7. selecting an address fills the fields", () => {
  it("each choice carries the full address, name, postcode and coordinates", () => {
    const [tesco] = addressOptions(RESULT);
    expect(tesco).toMatchObject({
      name: "Tesco Express",
      address: "Tesco Express, 12 Buchanan St, Glasgow, G1 1XX",
      postcode: "G1 1XX",
      lat: 55.861,
      lng: -4.251,
      placeId: "p1",
    });
  });

  it("missing coordinates stay null rather than becoming 0", () => {
    const [o] = addressOptions({ postcode: "G1 1XX", geocode: [], places: [{ place_id: "x", name: "Shop", vicinity: "1 High St" }] });
    expect(o.lat).toBeNull();
    expect(o.lng).toBeNull();
  });

  it("withPostcode adds the postcode only when it's missing", () => {
    expect(withPostcode("1 High St, Glasgow", "g11xx")).toBe("1 High St, Glasgow, G1 1XX");
    expect(withPostcode("1 High St, Glasgow G11XX", "G1 1XX")).toBe("1 High St, Glasgow G11XX");
    expect(withPostcode("", "G1 1XX")).toBe("G1 1XX");
  });
});

describe("places that are areas, not workplaces", () => {
  it("the town, street or postcode returned by Places are left out", () => {
    const area = (name, types) => ({ ...placeResult(name, "Greenock", `a_${name}`), types });
    const out = addressOptions({ ...RESULT, places: [area("Greenock", ["locality", "political"]), area("Main Street", ["route"]), ...RESULT.places] });
    expect(out.map((o) => o.title)).not.toContain("Greenock");
    expect(out.map((o) => o.title)).not.toContain("Main Street");
    expect(out[0].title).toBe("Tesco Express");
  });

  it("listings with no street (vicinity just 'United Kingdom') are left out", () => {
    const out = addressOptions({ ...RESULT, places: [placeResult("Lovely holiday flat", "United Kingdom", "v1"), ...RESULT.places] });
    expect(out.map((o) => o.title)).not.toContain("Lovely holiday flat");
    expect(out[0].title).toBe("Tesco Express");
  });
});
