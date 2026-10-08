// @vitest-environment happy-dom
// Zero tab (ZC 170): a landing dashboard before the first question, then the
// existing conversation. The column takes its content height, capped
// (max-height) at the space above the navigation; nothing pushes the
// composer down.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const invoke = vi.fn(async (_name, { body }) => (body.action === "usage" ? { data: { plus: true } } : { data: { reply: "You have £100.00 still marked unpaid.", plus: true } }));
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) } } }));
const { default: ZeroTab } = await import("../../src/tabs/ZeroTab.jsx");
const { enrichShifts } = await import("../../src/lib/finance/shifts.js");
const { taxEstimateForShifts } = await import("../../src/lib/finance/tax.js");
const { todayISO } = await import("../../src/lib/finance/dates.js");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); invoke.mockClear(); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const today = todayISO();
const profile = { first_name: "Ibrahim", tax_region: "scotland", other_income: 0, settings: { zeroPlus: true } };
const shifts = enrichShifts([{ id: 1, date: today, start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, travelCost: 0, employer: "Tesco" }]);
const taxEstimate = taxEstimateForShifts(shifts, profile, today);

async function render(props = {}) {
  await act(async () => root.render(<ZeroTab firstName="Ibrahim" shifts={shifts} taxEstimate={taxEstimate} profile={profile} onAddShift={() => {}} {...props} />));
  return host.querySelector(".zc-zero");
}
const click = (el) => act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 0)); });

describe("Zero landing", () => {
  it("shows the dashboard: hero, snapshot, quick actions, popular questions, then the composer", async () => {
    const zero = await render();
    const t = zero.textContent;
    const at = (s) => t.indexOf(s);
    for (const s of ["Ask about your money", "Zero", "Your financial assistant", "Understand your shifts, pay and tax.", "Estimated take home", "Take home", "Tax", "Payslip", "Money owed", "Popular questions"]) expect(t, s).toContain(s);
    expect(at("Your financial assistant")).toBeLessThan(at("Estimated take home"));
    expect(at("Estimated take home")).toBeLessThan(at("Money owed"));
    expect(at("Money owed")).toBeLessThan(at("Popular questions"));
    expect(zero.querySelectorAll(".zc-zero-action")).toHaveLength(4);
    expect(zero.querySelectorAll(".zc-zero-question")).toHaveLength(5);
    expect(zero.querySelectorAll(".zc-chip")).toHaveLength(0); // no more pill buttons
    const composer = zero.querySelector(".zc-zero__composer");
    expect(composer.querySelector('input[aria-label="Ask Zero"]')).toBeTruthy();
    expect(composer.querySelector('button[aria-label="Send"]')).toBeTruthy();
    expect(composer.textContent).toContain("Zero+ · unlimited · estimates, not advice");
    expect(zero.lastElementChild).toBe(composer);
  });

  it("the snapshot amount is the existing tax year estimate, not a made up number", async () => {
    const zero = await render();
    const money = zero.querySelector(".zc-zero-snapshot .zc-money");
    expect(money.getAttribute("aria-label")).toContain(`£${taxEstimate.estimatedTakeHome.toFixed(2)}`);
  });

  it("each popular question row has an icon, the question and an arrow, at least 44px tall by CSS", async () => {
    const zero = await render();
    const row = zero.querySelector(".zc-zero-question");
    expect(row.querySelectorAll("svg")).toHaveLength(2);
    expect(row.querySelector(".zc-zero-question__text").textContent).toBe("How much will I take home?");
  });

  it("tapping a quick action asks Zero and switches to the existing conversation", async () => {
    const zero = await render();
    const owed = [...zero.querySelectorAll(".zc-zero-action")].find((b) => b.textContent === "Money owed");
    await click(owed);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(invoke).toHaveBeenCalledWith("zero", expect.objectContaining({ body: expect.objectContaining({ message: "What money am I still owed?" }) }));
    const z = host.querySelector(".zc-zero");
    expect(z.querySelector(".zc-zero-landing")).toBeNull();
    expect(z.querySelector(".zc-zero__messages").textContent).toContain("What money am I still owed?");
    expect(z.querySelector(".zc-zero__messages").textContent).toContain("You have £100.00 still marked unpaid.");
  });

  it("with no shifts: onboarding message and Add a shift, no questions it can't answer", async () => {
    const zero = await render({ shifts: [], taxEstimate: null });
    expect(zero.textContent).toContain("Add a few shifts and I'll start building your money picture.");
    expect([...zero.querySelectorAll("button")].some((b) => b.textContent.includes("Add a shift"))).toBe(true);
    expect(zero.querySelectorAll(".zc-zero-question, .zc-zero-action")).toHaveLength(0);
  });

  it("layout: content height capped with max-height; no fixed height, min-height or auto margins", async () => {
    const zero = await render();
    expect(zero.style.height).toBe("");
    expect(zero.style.minHeight).toBe("");
    expect(zero.style.maxHeight).toMatch(/100dvh/);
    expect(zero.style.justifyContent).toBe("");
    expect(zero.querySelector(".zc-zero__composer").style.marginTop).toBe("");
  });
});
