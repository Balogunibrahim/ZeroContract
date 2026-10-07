// ZC 050: fast shift entry renders the right things in the right order.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AddShiftForm, { ShiftEstimate } from "../../src/components/AddShiftForm.jsx";
import { todayISO } from "../../src/lib/finance/dates.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const S = (o) => ({ start: "09:00", end: "17:00", rate: 12, travelCost: 0, workAddress: "", travelMode: null, distanceKm: null, paid: false, payday: null, notes: "", ...o });
const shifts = [
  S({ id: 1, date: "2026-09-01", employer: "Asda", rate: 11.5 }),
  S({ id: 2, date: "2026-10-01", employer: "Tesco", rate: 12.5, start: "08:00", end: "16:00", workAddress: "Tesco Port Glasgow", travelCost: 5.6, travelMode: "driving" }),
];
const employers = [{ name: "Asda", rate: 11.5 }, { name: "Tesco", rate: 12.5 }];
const render = (props = {}) =>
  renderToStaticMarkup(<AddShiftForm shifts={shifts} employers={employers} onSave={noop} onClose={noop} onAddEmployer={noop} {...props} />);

describe("Add shift, returning user", () => {
  const html = render();
  const t = text(html);

  it("employer, date, start and end come first, in that order", () => {
    const at = (s) => t.indexOf(s);
    expect(at("Employer")).toBeGreaterThan(-1);
    expect(at("Employer")).toBeLessThan(at("Date"));
    expect(at("Date")).toBeLessThan(at("Start"));
    expect(at("Start")).toBeLessThan(at("End"));
    expect(at("End")).toBeLessThan(at("More details"));
  });

  it("recent employers are one tap chips, last used is selected", () => {
    expect(html).toMatch(/aria-pressed="true"[^>]*>Tesco</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Asda</);
    expect(t).toContain("Other");
  });

  it("dated today with Today / Tomorrow shortcuts", () => {
    expect(html).toMatch(/aria-pressed="true"[^>]*>Today</);
    expect(html).toContain(`value="${todayISO()}"`);
  });

  it("known times, rate and travel are prefilled", () => {
    expect(html).toContain('value="08:00"');
    expect(html).toContain('value="16:00"');
    expect(t).toContain("£12.50/h · £5.60 travel · workplace set"); // details summary
  });

  it("rate isn't asked for again when it's known; optional details start collapsed", () => {
    expect(t).not.toContain("Hourly rate");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('id="zc-shift-more"');
  });

  it("live estimate is shown before saving, next to the Add shift button", () => {
    expect(html).toContain('aria-label="£100.00"'); // 8h × £12.50
    expect(t).toContain("8h × £12.50/h · before tax");
    expect(t).toContain("£5.60 travel · £11.80/h real rate");
    expect(html.indexOf("This shift pays")).toBeLessThan(html.indexOf(">Add shift</span>"));
    expect(html).toMatch(/type="submit"[^>]*form="zc-shift-form"/);
  });
});

describe("Add shift, first time", () => {
  const html = renderToStaticMarkup(<AddShiftForm shifts={[]} employers={[]} onSave={noop} onClose={noop} onAddEmployer={noop} />);
  const t = text(html);
  it("asks for employer and rate, no chips to choose from", () => {
    expect(html).not.toMatch(/class="zc-chip"[^>]*>Other</);
    expect(t).toContain("No employer / one off");
    expect(t).toContain("Hourly rate");
    expect(html).toContain('value="09:00"');
    expect(html).toContain('value="17:00"');
  });
  it("estimate explains what's missing instead of showing £0.00", () => {
    expect(t).toContain("Add an hourly rate to see what this shift pays.");
    expect(t).not.toContain("£0.00");
  });
});

describe("Edit shift", () => {
  const html = render({ editingShift: { ...shifts[1], notes: "Cover for Sam", payday: "2026-10-10" } });
  const t = text(html);
  it("keeps every saved value and opens the details", () => {
    expect(t).toContain("Edit shift");
    expect(t).toContain("Save changes");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Cover for Sam");
    expect(html).toContain('value="2026-10-10"');
    expect(html).toContain('value="Tesco Port Glasgow"');
    expect(html).toContain('value="2026-10-01"');
  });
});

describe("estimate", () => {
  const est = (h, r, tr) => text(renderToStaticMarkup(<ShiftEstimate hours={h} rate={r} travel={tr} />));
  it("part hours and pennies", () => {
    expect(est(7.5, 11.44, 0)).toContain("7h 30m × £11.44/h");
  });
  it("no travel line when there's no travel", () => {
    expect(est(8, 12, 0)).not.toContain("real rate");
  });
});

describe("ZC 051: optional details are discoverable", () => {
  it("collapsed summary names the optional fields when nothing is set", () => {
    const t = text(renderToStaticMarkup(<AddShiftForm shifts={[]} employers={[]} onSave={noop} onClose={noop} onAddEmployer={noop} />));
    expect(t).toContain("Optional: rate, travel, payday, notes, workplace");
  });
  it("every optional field is labelled optional and has a hint", () => {
    const html = render({ editingShift: shifts[1] });
    const t = text(html);
    for (const label of ["Workplace address", "Travel cost, round trip", "Payday", "Notes"]) expect(t).toContain(`${label} (optional)`);
    expect(t).toContain("When you expect to be paid for this shift");
    expect(t).toContain("Fuel, fares or parking for getting there and back");
  });
  it("no errors are shown before the user has done anything", () => {
    expect(render()).not.toContain("zc-field__error");
    expect(render()).not.toContain('aria-invalid="true"');
  });
});

describe("estimate with no hours", () => {
  it("asks for times instead of showing £0.00", () => {
    const t = text(renderToStaticMarkup(<ShiftEstimate hours={0} rate={12.5} travel={0} />));
    expect(t).toContain("Set a start and end time to see what this shift pays.");
    expect(t).not.toContain("£0.00");
  });
});
