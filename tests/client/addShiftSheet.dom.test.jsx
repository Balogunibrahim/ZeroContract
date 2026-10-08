// @vitest-environment happy-dom
// Add shift on a phone (8 Oct 2026 production report): the chosen workplace
// address must be readable in full, the pay calculation must appear once, and
// the pay summary and Add shift button must sit below the form, never on it.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";

let autocompleteSelect;
vi.mock("../../src/utils/mapsUtils", () => ({
  attachAutocomplete: vi.fn(async (_input, onSelect) => { autocompleteSelect = onSelect; }),
  getDistance: vi.fn(),
  estimateTravelCost: vi.fn(() => 0),
  findAddressesByPostcode: vi.fn(),
}));
vi.mock("../../src/utils/calendar", () => ({ downloadShiftICS: vi.fn() }));

const { default: AddShiftForm } = await import("../../src/components/AddShiftForm.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); autocompleteSelect = null; });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = (el) => act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); });
const button = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name);

// The shift from the report: Ross, 20:00 to 01:15 at £15/h = 5h 15m, £78.75.
const ross = { id: "s1", date: "2026-10-10", employer: "Ross", start: "20:00", end: "01:15", rate: 15, travelCost: 0, workAddress: "", travelMode: null, paid: false, payday: null, notes: "" };
const LONG = "Affordable Luxuries | Inverclyde's Kitchen & Bathroom Specialists, 52 Regent Street, Greenock, PA15 4RG";

async function openForm(props = {}) {
  act(() => root.render(<AddShiftForm shifts={[ross]} employers={[{ name: "Ross", rate: 15 }]} onSave={vi.fn()} onClose={vi.fn()} onAddEmployer={vi.fn()} {...props} />));
  await flush();
  const more = [...document.querySelectorAll("button")].find((b) => /More details/.test(b.textContent) && b.getAttribute("aria-expanded") === "false");
  if (more) await click(more);
  await flush();
  return document.querySelector('[role="dialog"]');
}

describe("Add shift: chosen workplace address", () => {
  it("a postcode match shows the complete address (number, street, town, postcode)", async () => {
    const lookupPostcode = vi.fn(async (pc) => ({
      postcode: pc,
      geocode: [],
      reverse: [],
      places: [{ name: "The Salvation Army", vicinity: "57 Regent Street, Greenock", place_id: "p1", types: ["point_of_interest"], geometry: { location: { lat: () => 55.946, lng: () => -4.76 } } }],
    }));
    const dlg = await openForm({ lookupPostcode });
    const pc = dlg.querySelector("#zc-work-postcode-input");
    await act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(pc, "PA15 4RG");
      pc.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    await click(button("Find address"));
    await flush();
    await click(dlg.querySelector(".zc-address-option"));
    await flush();
    const full = dlg.querySelector(".zc-address-full");
    expect(full.textContent).toBe("The Salvation Army, 57 Regent Street, Greenock, PA15 4RG");
    expect(full.textContent).toContain("57 Regent Street");
    expect(full.textContent).toContain("Greenock");
    expect(full.textContent).toContain("PA15 4RG");
  });

  it("Google's trailing ', UK' is removed from the display, the rest is kept", async () => {
    const dlg = await openForm();
    expect(autocompleteSelect).toBeTypeOf("function");
    await act(async () => autocompleteSelect("57 Regent St, Greenock PA15 4RG, UK"));
    const full = dlg.querySelector(".zc-address-full");
    expect(full.textContent).toBe("57 Regent St, Greenock PA15 4RG");
    expect(full.textContent).not.toMatch(/UK$/);
  });

  it("a long address is shown in full (no ellipsis) in an element that wraps", async () => {
    const dlg = await openForm({ editingShift: { ...ross, workAddress: `${LONG}, UK` } });
    const full = dlg.querySelector(".zc-address-full");
    expect(full.textContent).toBe(LONG);
    expect(full.textContent).not.toContain("…");
    const css = readFileSync(resolve(cwd(), "src/styles/ui.css"), "utf8");
    const rule = css.match(/\.zc-address-full\s*\{([^}]*)\}/)[1];
    expect(rule).toMatch(/overflow-wrap:\s*anywhere/);
    expect(rule).not.toMatch(/text-overflow|white-space:\s*nowrap|line-clamp/);
  });

  it("the stored address is unchanged (only the display drops ', UK')", async () => {
    const onSave = vi.fn();
    const dlg = await openForm({ onSave });
    await act(async () => autocompleteSelect("57 Regent St, Greenock PA15 4RG, UK"));
    const input = [...dlg.querySelectorAll("input")].find((i) => i.value.includes("Regent"));
    expect(input.value).toBe("57 Regent St, Greenock PA15 4RG, UK");
  });
});

describe("Add shift: pay summary and button", () => {
  it("the pay calculation appears exactly once", async () => {
    const dlg = await openForm({ editingShift: ross });
    expect(dlg.querySelectorAll(".zc-shift-estimate").length).toBe(1);
    expect(dlg.querySelectorAll(".zc-shift-estimate__detail").length).toBe(1);
    expect(dlg.textContent.match(/5h 15m × £15\.00\/h · before tax/g)).toHaveLength(1);
    expect(dlg.querySelector(".zc-shift-estimate").textContent).toContain("78");
  });

  it("the summary and Add shift button live in a footer after the scrolling body, not inside it", async () => {
    const dlg = await openForm();
    const body = dlg.querySelector(":scope > .zc-dialog__body");
    const footer = dlg.querySelector(":scope > .zc-dialog__footer");
    expect(body).toBeTruthy();
    expect(footer).toBeTruthy();
    expect(body.compareDocumentPosition(footer) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body.contains(footer)).toBe(false);
    expect(body.querySelector("form textarea")).toBeTruthy(); // notes are in the body
    const submit = [...footer.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add shift");
    expect(submit).toBeTruthy();
    expect(submit.getAttribute("form")).toBe(dlg.querySelector("form").id);
    expect(footer.querySelector(".zc-shift-estimate")).toBeTruthy();
  });

  it("layout: only the body scrolls, the footer is in flow (no sticky, fixed or negative margins) and clears the iPhone home indicator", () => {
    const css = readFileSync(resolve(cwd(), "src/styles/ui.css"), "utf8");
    const rules = [...css.matchAll(/([^{}]*\.zc-dialog--form[^{}]*)\{([^}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
    const get = (sel) => rules.filter((r) => r.sel.endsWith(sel)).map((r) => r.body).join(";");
    expect(get(".zc-dialog--form")).toMatch(/display:\s*flex/);
    expect(get(".zc-dialog--form")).toMatch(/flex-direction:\s*column/);
    expect(get(".zc-dialog--form .zc-dialog__body")).toMatch(/overflow-y:\s*auto/);
    expect(get(".zc-dialog--form .zc-dialog__body")).toMatch(/min-height:\s*0/);
    const footer = get(".zc-dialog--form .zc-dialog__footer");
    expect(footer).toMatch(/flex:\s*0 0 auto/);
    expect(footer).toMatch(/safe-area-inset-bottom/);
    for (const r of rules) {
      expect(r.body, r.sel).not.toMatch(/position:\s*(sticky|fixed)/);
      expect(r.body, r.sel).not.toMatch(/margin[^:;]*:\s*[^;]*calc\(\s*-1/);
    }
  });
});
