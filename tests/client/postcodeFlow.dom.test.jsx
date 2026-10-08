// @vitest-environment happy-dom
// Postcode search in the real "Add a workplace" dialog, driven like a user:
// type a postcode, tap Find address, pick a result, name the workplace.
// The lookup is the injectable seam; replies use Google's real shapes
// (fixtures/google.js). No postcode is hardcoded in the app.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { postcodeResult, streetResult, placeResult, geocoderResult } from "./fixtures/google.js";

vi.mock("../../src/utils/mapsUtils", () => ({ attachAutocomplete: vi.fn(), findAddressesByPostcode: vi.fn() }));
vi.mock("../../src/utils/pushNotifications", () => ({ getCurrentSubscriptionStatus: async () => "not-subscribed", enablePushNotifications: async () => {}, disablePushNotifications: async () => {}, isIOS: () => false, isStandalone: () => true }));
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {}, functions: { invoke: async () => ({ data: null }) } } }));

const { WorkplaceEditor } = await import("../../src/tabs/ProfileTab.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const byLabel = (text) => [...document.querySelectorAll("label")].find((l) => l.textContent.trim().toLowerCase().startsWith(text.toLowerCase()));
const inputFor = (text) => { const l = byLabel(text); return l?.htmlFor ? document.getElementById(l.htmlFor) : l?.parentElement?.querySelector("input"); };
const button = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
const typeInto = (el, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
const click = (el) => act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** A Google style reply for whatever postcode was asked for. */
const replyFor = (pc, { streets = 0, places = 0 } = {}) => ({
  postcode: pc,
  geocode: [postcodeResult(pc, "Greenock")],
  reverse: [...Array(streets)].map((_, i) => streetResult(String(i + 1), "Main Street", "Greenock", pc)),
  places: [...Array(places)].map((_, i) => placeResult(`Shop ${i + 1}`, `${10 + i} Main Street, Greenock`, `pl_${i}`)),
});

function open(lookup, onSubmit = vi.fn(async () => null)) {
  act(() => root.render(<WorkplaceEditor lookup={lookup} onClose={() => {}} onSubmit={onSubmit} />));
  return { postcode: inputFor("Workplace postcode"), address: inputFor("Address"), name: inputFor("Name"), onSubmit };
}

describe("Add a workplace: postcode search", () => {
  it("valid postcode with results: a clean list under the postcode, no raw reply anywhere", async () => {
    const lookup = vi.fn(async (pc) => replyFor(pc, { streets: 3 }));
    const f = open(lookup);
    await typeInto(f.postcode, "PA15 4RG");
    await click(button("Find address"));
    await flush();
    expect(lookup).toHaveBeenCalledWith("PA15 4RG");
    const options = [...document.querySelectorAll(".zc-address-option")].map((b) => b.textContent);
    expect(options).toEqual([
      "1 Main Street, Greenock PA15 4RG",
      "2 Main Street, Greenock PA15 4RG",
      "3 Main Street, Greenock PA15 4RG",
      "Greenock PA15 4RGAdd the house or building number if you need it.",
    ]);
    expect(document.body.innerHTML).not.toMatch(/\[object Object\]|address_components|formatted_address|Something went wrong/);
    expect(f.address.value).toBe(""); // nothing chosen yet
    expect(f.address.placeholder).toBe("Select an address");
  });

  it("multiple returned addresses include named premises first, deduplicated", async () => {
    const f = open(async (pc) => ({ ...replyFor(pc, { streets: 2, places: 2 }), reverse: [...replyFor(pc, { streets: 2 }).reverse, ...replyFor(pc, { streets: 2 }).reverse] }));
    await typeInto(f.postcode, "G2 3AB");
    await click(button("Find address"));
    await flush();
    const titles = [...document.querySelectorAll(".zc-address-option__title")].map((n) => n.textContent);
    expect(titles.slice(0, 2)).toEqual(["Shop 1", "Shop 2"]);
    expect(titles.filter((t) => t.startsWith("1 Main Street")).length).toBe(1);
  });

  it("selecting an address fills ADDRESS, then the NAME can be typed and saved", async () => {
    const f = open(async (pc) => replyFor(pc, { streets: 2 }));
    await typeInto(f.postcode, "PA15 4RG");
    await click(button("Find address"));
    await flush();
    await click(document.querySelectorAll(".zc-address-option")[1]);
    expect(f.address.value).toBe("2 Main Street, Greenock PA15 4RG");
    expect(document.querySelectorAll(".zc-address-option").length).toBe(0); // list closes
    await typeInto(f.name, "Tesco Glasgow");
    await click(button("Save"));
    await flush();
    expect(f.onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Tesco Glasgow", address: "2 Main Street, Greenock PA15 4RG", postcode: "PA15 4RG", lat: 55.94, lng: -4.76 }));
  });

  it("lowercase postcode is normalised before the lookup", async () => {
    const lookup = vi.fn(async (pc) => replyFor(pc, { streets: 1 }));
    const f = open(lookup);
    await typeInto(f.postcode, "  pa15 4rg ");
    await click(button("Find address"));
    await flush();
    expect(lookup).toHaveBeenCalledWith("PA15 4RG");
    expect(f.postcode.value).toBe("PA15 4RG");
  });

  it("postcode without a space is formatted before the lookup", async () => {
    const lookup = vi.fn(async (pc) => replyFor(pc, { streets: 1 }));
    const f = open(lookup);
    await typeInto(f.postcode, "PA154RG");
    await click(button("Find address"));
    await flush();
    expect(lookup).toHaveBeenCalledWith("PA15 4RG");
  });

  it("valid postcode with no results: friendly message and manual entry", async () => {
    const f = open(async (pc) => ({ postcode: pc, geocode: [], reverse: [], places: [] }));
    await typeInto(f.postcode, "ZZ9 9ZZ");
    await click(button("Find address"));
    await flush();
    expect(document.body.textContent).toContain("We couldn't find an address for that postcode.");
    expect(button("Enter address manually")).toBeTruthy();
  });

  it("a reply for a different place (Google's nearest match) counts as no result", async () => {
    const f = open(async (pc) => ({ postcode: pc, geocode: [postcodeResult("AB1 2CD", "Elsewhere")], reverse: [], places: [] }));
    await typeInto(f.postcode, "PA15 4RG");
    await click(button("Find address"));
    await flush();
    expect(document.body.textContent).toContain("We couldn't find an address for that postcode.");
  });

  it("API failure: says so plainly, address box still usable", async () => {
    const f = open(async () => { throw Object.assign(new Error("RefererNotAllowedMapError"), { code: "unavailable" }); });
    await typeInto(f.postcode, "PA15 4RG");
    await click(button("Find address"));
    await flush();
    expect(document.body.textContent).toContain("We couldn't find that postcode. Try again or enter the address manually.");
    expect(document.body.textContent).not.toMatch(/RefererNotAllowed|Something went wrong/);
    expect(f.address.disabled).toBe(false);
  });

  it("malformed API responses never reach the screen", async () => {
    for (const bad of [null, "Sorry! Something went wrong.", { postcode: "X", geocode: "oops" }, { postcode: "X", geocode: [{ formatted_address: { line: 1 } }, 42, null] }, [geocoderResult({ formatted: "1 Main Street", types: ["street_address"] })]]) {
      const f = open(async () => bad);
      await typeInto(f.postcode, "PA15 4RG");
      await click(button("Find address"));
      await flush();
      const t = document.body.textContent;
      expect(t, JSON.stringify(bad)).toMatch(/We couldn't find (that postcode|an address for that postcode)/);
      expect(document.body.innerHTML).not.toMatch(/\[object Object\]|Something went wrong|oops/);
      expect(f.address.value).toBe("");
    }
  });

  it("invalid and empty postcodes are caught before any request", async () => {
    const lookup = vi.fn();
    const f = open(lookup);
    await click(button("Find address"));
    expect(document.body.textContent).toContain("Enter a postcode, like G1 1XX.");
    await typeInto(f.postcode, "PA15");
    await click(button("Find address"));
    expect(document.body.textContent).toContain("That doesn't look like a full UK postcode.");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("Find address is disabled with a loading state while it runs, and repeated taps make one request", async () => {
    let finish;
    const lookup = vi.fn((pc) => new Promise((r) => { finish = () => r(replyFor(pc, { streets: 1 })); }));
    const f = open(lookup);
    await typeInto(f.postcode, "PA15 4RG");
    const findBtn = button("Find address");
    await click(findBtn);
    const busy = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Finding"));
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    await click(busy); await click(busy);
    findBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(lookup).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    await flush();
    expect(button("Find address").disabled).toBe(false);
  });

  it("manual fallback: Enter address manually focuses ADDRESS for typing", async () => {
    const f = open(async () => { throw new Error("down"); });
    await click(button("Enter address manually"));
    expect(document.activeElement).toBe(f.address);
    await typeInto(f.address, "Unit 4, Port Glasgow Road, Greenock");
    await typeInto(f.name, "Tesco Glasgow");
    await click(button("Save"));
    await flush();
    expect(f.onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Tesco Glasgow", address: "Unit 4, Port Glasgow Road, Greenock", postcode: undefined }));
  });

  it("each result shows the place name AND its complete address underneath (regression)", async () => {
    const pc = "PA15 4RG";
    const f = open(async () => ({
      postcode: pc,
      geocode: [postcodeResult(pc, "Greenock")],
      reverse: [],
      places: [
        placeResult("The Salvation Army", "57 Regent Street, Greenock", "p1"),
        placeResult("Well Pharmacy", "34 Roxburgh Street, Greenock", "p2"),
        { ...placeResult("Douglas Rae", "", "p3"), formatted_address: "55 Regent St, Greenock PA15 4RG, UK" },
      ],
    }));
    await typeInto(f.postcode, pc);
    await click(button("Find address"));
    await flush();
    const rows = [...document.querySelectorAll(".zc-address-option")].map((b) => [
      b.querySelector(".zc-address-option__title")?.textContent,
      b.querySelector(".zc-address-option__detail")?.textContent,
    ]);
    expect(rows.slice(0, 3)).toEqual([
      ["The Salvation Army", "57 Regent Street, Greenock, PA15 4RG"],
      ["Well Pharmacy", "34 Roxburgh Street, Greenock, PA15 4RG"],
      ["Douglas Rae", "55 Regent St, Greenock PA15 4RG"], // formatted_address used, only ", UK" removed
    ]);
    expect(document.body.textContent).not.toMatch(/…|, UK\b/);
    // Choosing stores the full address, not just the name.
    await click(document.querySelectorAll(".zc-address-option")[0]);
    expect(f.address.value).toBe("The Salvation Army, 57 Regent Street, Greenock, PA15 4RG");
  });
});


// The address line must wrap, never be cut off with an ellipsis.
describe("address result styles", () => {
  it("title and address wrap and are never truncated", () => {
    const css = readFileSync(resolve(cwd(), "src/styles/ui.css"), "utf8");
    for (const cls of ["zc-address-option__title", "zc-address-option__detail"]) {
      const rule = css.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`))?.[1] || "";
      expect(rule, cls).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule, cls).not.toMatch(/text-overflow|white-space:\s*nowrap|-webkit-line-clamp/);
    }
  });
});
