// @vitest-environment happy-dom
// Sign in redesign PR 3: the first run welcome is Home's no shifts card.
// No full screen dialog, no dismiss button; it goes away when the first
// shift is saved. The intro animation plays on every visit, then log in.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { act } from "react";
import HomeTab from "../../src/tabs/HomeTab.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const NOW = new Date("2026-10-07T08:00:00Z");
const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const render = (shifts, extra = {}) => renderToStaticMarkup(<HomeTab firstName="Sam" shifts={enrichShifts(shifts)} onAddShift={noop} onViewShift={noop} onNavigate={noop} now={NOW} {...extra} />);
const shift = { id: 1, date: "2026-10-08", start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco" };
const app = readFileSync(resolve("src/App.jsx"), "utf8");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null; });

describe("welcome card on Home", () => {
  it("with no shifts: greets by name, explains the app, one Add a shift action, no dismiss", () => {
    const html = render([]);
    const t = text(html);
    expect(t).toContain("Good morning, Sam");
    expect(t).toContain("Welcome to ZeroContract");
    expect(t).toContain("Add your first shift");
    expect(t).toContain("keeps track of the shifts you work, what you've earned and what you're still owed");
    const buttons = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]).trim());
    expect(buttons).toEqual(["Add a shift"]);
    expect(t).not.toMatch(/explore first|dismiss|skip/i);
  });

  it("is not a dialog and doesn't block the screen", () => {
    expect(render([])).not.toMatch(/role="dialog"|aria-modal/);
  });

  it("disappears once there is a shift", () => {
    const t = text(render([shift]));
    expect(t).not.toContain("Welcome to ZeroContract");
    expect(t).not.toContain("Add your first shift");
  });

  it("Add a shift opens the existing add shift form", async () => {
    const onAddShift = vi.fn();
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    await act(async () => root.render(<HomeTab firstName="Sam" shifts={[]} onAddShift={onAddShift} onViewShift={noop} onNavigate={noop} now={NOW} />));
    await act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent.includes("Add a shift")).click(); });
    expect(onAddShift).toHaveBeenCalledTimes(1);
    // App passes the shared editor's openAdd, the same form used everywhere.
    expect(app).toMatch(/<HomeTab[\s\S]*?onAddShift=\{editor\.openAdd\}/);
  });
});

describe("the full screen welcome is gone", () => {
  it("App no longer renders it or keeps its state", () => {
    expect(app).not.toMatch(/OnboardingWelcome|onboardingDismissed|showOnboarding/);
    expect(existsSync(resolve("src/components/OnboardingWelcome.jsx"))).toBe(false);
  });
});

describe("intro animation and signed out entry", () => {
  it("the intro plays on every visit: nothing is stored to skip it", () => {
    expect(app).toMatch(/const \[introDone, setIntroDone\] = useState\(false\);/);
    expect(app).not.toMatch(/zc_intro/);
  });

  it("signed out visitors go straight to log in; the marketing page is gone", () => {
    expect(app).toMatch(/const \[authEntry, setAuthEntry\] = useState\("login"\);/);
    expect(app).not.toMatch(/Landing/);
    expect(existsSync(resolve("src/components/Landing.jsx"))).toBe(false);
  });
});
