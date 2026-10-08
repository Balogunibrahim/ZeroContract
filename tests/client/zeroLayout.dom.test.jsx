// @vitest-environment happy-dom
// Zero tab layout (8 Oct 2026): the screen used to be a fixed full viewport
// height with the messages area set to flex: 1, so a short conversation left
// a large empty gap above the composer. The screen now takes its content
// height, capped (max-height) at the space above the navigation.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { functions: { invoke: async () => ({ data: null }) } } }));
const { default: ZeroTab } = await import("../../src/tabs/ZeroTab.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const profile = { first_name: "Ibrahim", tax_region: "scotland", settings: { zeroPlus: true } };
const shifts = [{ id: 1, date: "2026-10-05", start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, travelCost: 0, employer: "Tesco" }];

async function render() {
  await act(async () => root.render(<ZeroTab firstName="Ibrahim" shifts={shifts} profile={profile} onAddShift={() => {}} />));
  return host.querySelector(".zc-zero");
}

describe("Zero layout", () => {
  it("takes its content height: max-height cap, never a fixed height or min-height", async () => {
    const zero = await render();
    expect(zero.style.height).toBe("");
    expect(zero.style.minHeight).toBe("");
    expect(zero.style.maxHeight).toMatch(/100dvh/);
  });

  it("the messages area doesn't stretch to fill the screen (no flex-grow)", async () => {
    const zero = await render();
    const msgs = zero.querySelector(".zc-zero__messages");
    expect(msgs.style.flex).toMatch(/^0 1 auto$/);
    expect(msgs.style.flexGrow === "" || msgs.style.flexGrow === "0").toBe(true);
    expect(msgs.style.overflowY).toBe("auto"); // a long conversation scrolls here, composer stays in view
  });

  it("order is unchanged: eyebrow, heading, greeting, suggestions, composer, Zero+ line", async () => {
    const zero = await render();
    const t = zero.textContent;
    const at = (s) => t.indexOf(s);
    expect(at("Ask about your money")).toBeGreaterThan(-1);
    expect(at("Ask about your money")).toBeLessThan(at("Zero"));
    expect(at("Ask me anything about your shifts, pay, or tax.")).toBeGreaterThan(-1);
    expect(at("How much will I take home?")).toBeGreaterThan(at("Ask me anything"));
    const composer = zero.querySelector(".zc-zero__composer");
    expect(composer.querySelector('input[aria-label="Ask Zero"]')).toBeTruthy();
    expect(composer.textContent).toContain("Zero+ · unlimited · estimates, not advice");
    expect(zero.lastElementChild).toBe(composer);
  });

  it("composer is separated from the suggestions by normal spacing (24px), with no auto margins", async () => {
    const zero = await render();
    const composer = zero.querySelector(".zc-zero__composer");
    expect(composer.style.padding.split(" ")[0]).toBe("var(--zc-space-6)");
    expect(composer.style.marginTop).toBe("");
    expect(zero.style.justifyContent).toBe("");
  });

  it("eyebrow sits close to the heading", async () => {
    const zero = await render();
    const eyebrow = [...zero.querySelectorAll(".zc-eyebrow")].find((e) => /Ask about your money/.test(e.textContent));
    expect(eyebrow.style.margin).toBe("0px 0px 2px");
  });
});
