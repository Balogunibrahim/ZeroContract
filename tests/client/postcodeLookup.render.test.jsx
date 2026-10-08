// ZC 150: postcode search and saved workplaces render the right things.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PostcodeLookup from "../../src/components/PostcodeLookup.jsx";
import AddShiftForm from "../../src/components/AddShiftForm.jsx";
import { addressOptions } from "../../src/lib/postcode.js";
import { geocoderResult, placeResult } from "./fixtures/google.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const OPTIONS = addressOptions({
  postcode: "G1 1XX",
  geocode: [geocoderResult({ formatted: "Buchanan St, Glasgow G1 1XX, UK", types: ["postal_code"], parts: [["G1 1XX", "postal_code"]] })],
  places: [placeResult("Tesco Express", "12 Buchanan St, Glasgow", "p1")],
});

describe("PostcodeLookup", () => {
  it("shows a postcode box and a Find address button, both full size targets", () => {
    const html = renderToStaticMarkup(<PostcodeLookup onSelect={noop} onManual={noop} />);
    expect(text(html)).toContain("Postcode");
    expect(html).toMatch(/autoComplete="postal-code"|autocomplete="postal-code"/);
    expect(html).toContain('placeholder="G1 1XX"');
    expect(html).toMatch(/class="zc-btn zc-btn--secondary[^"]*"[^>]*>.*Find address/);
    expect(text(html)).toContain("Enter address manually");
  });

  it("an invalid postcode shows the message under the box", () => {
    const html = renderToStaticMarkup(<PostcodeLookup onSelect={noop} initial={{ postcode: "G1", fieldError: "That doesn't look like a full UK postcode. Check it, like G1 1XX." }} />);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/role="alert"/);
    expect(text(html)).toContain("full UK postcode");
  });

  it("multiple results are listed as tappable options with Google credit", () => {
    const html = renderToStaticMarkup(<PostcodeLookup onSelect={noop} initial={{ postcode: "G1 1XX", status: "results", options: OPTIONS }} />);
    const t = text(html);
    expect(t).toContain("2 matches. Tap one to use it.");
    expect((html.match(/class="zc-address-option"/g) || []).length).toBe(2);
    expect(t).toContain("Tesco Express");
    expect(t).toContain("12 Buchanan St, Glasgow, G1 1XX");
    expect(t).toContain("Powered by Google");
  });

  it("no results offers manual entry instead of a dead end", () => {
    const html = renderToStaticMarkup(<PostcodeLookup onSelect={noop} onManual={noop} initial={{ postcode: "G1 1XX", status: "empty", message: "We couldn't find an address for that postcode." }} />);
    const t = text(html);
    expect(t).toContain("We couldn't find an address for that postcode.");
    expect((t.match(/Enter address manually/g) || []).length).toBe(1);
  });
});

describe("Add shift with saved workplaces", () => {
  const workplaces = [
    { id: "w1", name: "Tesco Glasgow", address: "Tesco Express, 12 Buchanan St, Glasgow, G1 1XX", postcode: "G1 1XX", lat: 55.86, lng: -4.25 },
    { id: "w2", name: "Care Home Glasgow", address: "30 Buchanan St, Glasgow, G1 1XX", postcode: "G1 1XX", lat: null, lng: null },
  ];
  const shifts = [{ id: 1, date: "2026-10-01", employer: "Tesco", rate: 12.5, start: "06:00", end: "14:00", workAddress: workplaces[0].address, travelCost: 3.6, travelMode: "transit", paid: false }];
  const render = (props = {}) => renderToStaticMarkup(
    <AddShiftForm shifts={shifts} employers={[{ name: "Tesco", rate: 12.5 }]} workplaces={workplaces} onSave={noop} onClose={noop} onAddEmployer={noop} onSaveWorkplace={noop} {...props} />,
  );

  it("saved workplaces are one tap chips between employer and date, current one selected", () => {
    const html = render();
    const t = text(html);
    expect(t.indexOf("Employer")).toBeLessThan(t.indexOf("Workplace"));
    expect(t.indexOf("Workplace")).toBeLessThan(t.indexOf("Date"));
    expect(html).toMatch(/aria-pressed="true"[^>]*>Tesco Glasgow</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Care Home Glasgow</);
    expect(t).toContain("Tesco Express, 12 Buchanan St, Glasgow, G1 1XX");
  });

  it("the returning user's shift is ready to save: times, rate, workplace and travel known", () => {
    const html = render();
    expect(html).toContain('value="06:00"');
    expect(html).toContain('value="14:00"');
    expect(text(html)).toContain("£12.50/h · £3.60 travel · Tesco Glasgow");
  });

  it("with no saved workplaces there's no extra row; the form is as before", () => {
    const t = text(render({ workplaces: [] }));
    expect(t).not.toMatch(/Workplace (?!set)/);
    expect(t).toContain("workplace set");
  });

  it("editing shows postcode search, the manual address box, and no Save button for a saved address", () => {
    const html = render({ editingShift: { ...shifts[0], notes: "", payday: null, distanceKm: null } });
    const t = text(html);
    expect(t).toContain("Workplace postcode");
    expect(t).toContain("Find address");
    expect(t).toContain("Workplace address");
    expect(t).toContain("Saved as Tesco Glasgow");
    expect(t).not.toContain("Save as workplace");
  });

  it("an address that isn't saved yet offers Save as workplace", () => {
    const html = render({ editingShift: { ...shifts[0], workAddress: "5 High St, Paisley", notes: "", payday: null, distanceKm: null } });
    expect(text(html)).toContain("Save as workplace");
  });
});
