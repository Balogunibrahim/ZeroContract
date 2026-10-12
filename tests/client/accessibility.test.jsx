// ZC 133: accessibility baseline. See docs/accessibility.md.
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { functions: { invoke: async () => ({ data: null }) }, auth: {} } }));
vi.mock("../../src/utils/pushNotifications", () => ({ getCurrentSubscriptionStatus: async () => "not-subscribed", enablePushNotifications: async () => {}, disablePushNotifications: async () => {}, isIOS: () => false, isStandalone: () => true }));

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("every overlay behaves like a dialog", () => {
  const overlays = [
    "src/components/TimesheetExport.jsx",
    "src/components/ShiftComparison.jsx",
    "src/components/Paywall.jsx",
    "src/components/PrivacyPolicy.jsx",
    "src/components/OnboardingWelcome.jsx",
    "src/tabs/ProfileTab.jsx",
  ];
  it.each(overlays)("%s: Escape, focus trap and return, and a named dialog", (p) => {
    const src = read(p);
    expect(src).toMatch(/useModalBehaviour\(panelRef, \{ onClose(: onDismiss)? \}\)/);
    expect(src).toMatch(/ref=\{panelRef\}\s+role="dialog" aria-modal="true" aria-labelledby=\{titleId\} tabIndex=\{-1\}/);
    expect(src).toMatch(/id=\{titleId\}/);
  });
  it("the shared Modal and Sheet use the same behaviour", () => {
    expect(read("src/components/ui/Overlay.jsx")).toMatch(/useModalBehaviour\(panelRef, \{ open, onClose, dismissible, initialFocusRef \}\)/);
    const hook = read("src/components/ui/useModalBehaviour.js");
    expect(hook).toMatch(/e\.key === "Escape" && dismissible/);
    expect(hook).toMatch(/previouslyFocused\.focus/);
    expect(hook).toMatch(/document\.body\.style\.overflow = "hidden"/);
  });
});

describe("Settings switches", () => {
  it("are named switches with state and a 44px tap area", async () => {
    const { default: ProfileTab } = await import("../../src/tabs/ProfileTab.jsx");
    const html = renderToStaticMarkup(<ProfileTab profile={{ first_name: "B", settings: { weeklySummary: true, travelAuto: false } }} session={{ user: { email: "a@b.c" } }} onSave={async () => null} />);
    const switches = [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => m[0]);
    expect(switches).toHaveLength(3);
    for (const s of switches) {
      expect(s).toMatch(/aria-checked="(true|false)"/);
      expect(s).toMatch(/aria-label="(Shift reminders|Weekly earnings summary|Travel &amp; maps)"/);
      expect(s).toMatch(/min-height:44px/);
    }
    expect(html).toMatch(/aria-checked="true" aria-label="Weekly earnings summary"/);
    expect(html).toMatch(/aria-checked="false" aria-label="Travel &amp; maps"/);
  });
});

describe("visible focus", () => {
  it("the global focus ring doesn't change an element's shape", () => {
    expect(read("src/index.css")).toMatch(/:focus-visible \{\s*outline: 2px solid var\(--zc-color-focus\);\s*outline-offset: 2px;\s*\}/);
  });
  it("no control removes its outline inline, except the Zero box which rings its whole pill", () => {
    for (const p of ["src/components/ShiftComparison.jsx", "src/components/TimesheetExport.jsx", "src/components/ResetPassword.jsx", "src/tabs/ProfileTab.jsx"]) {
      expect(read(p), p).not.toMatch(/outline: "none"/);
    }
    expect(read("src/tabs/ZeroTab.jsx")).toMatch(/<form className="zc-ask"/);
    expect(read("src/styles/ui.css")).toMatch(/\.zc-ask:focus-within \{ outline: 3px solid var\(--zc-color-focus\)/);
  });
});

describe("landmarks, headings and links", () => {
  it("landing page: header, nav, main, footer, and keyboard reachable links", () => {
    const l = read("src/components/Landing.jsx");
    expect(l).toMatch(/<header className="wrap">/);
    expect(l).toMatch(/<nav className="navlinks" aria-label="Page">/);
    expect(l).toMatch(/<main>/);
    expect(l).toMatch(/<footer className="foot">/);
    expect(l).not.toMatch(/<a onClick=/);
    expect(l).toMatch(/<div className="phonewrap" aria-hidden="true">/);
  });
  it("sign in and reset password: a main landmark and a level one heading", () => {
    // Both screens render through the shared auth layout, which owns them.
    const layout = read("src/components/auth/AuthLayout.jsx");
    expect(layout).toMatch(/<main className="zc-auth">/);
    expect(layout).toMatch(/<h1 className="zc-h2 zc-auth__title">/);
    for (const p of ["src/components/AuthScreen.jsx", "src/components/ResetPassword.jsx"]) {
      expect(read(p), p).toMatch(/import AuthLayout from "\.\/auth\/AuthLayout"/);
      expect(read(p), p).not.toMatch(/<main\b/);
    }
  });
  it("form errors are announced", () => {
    for (const p of ["src/components/AuthScreen.jsx", "src/components/ResetPassword.jsx", "src/components/Paywall.jsx", "src/components/NotificationToggle.jsx", "src/components/ShiftComparison.jsx"]) {
      expect(read(p), p).toMatch(/<p role="alert"/);
    }
  });
});

describe("contrast", () => {
  it("the legacy tints follow the theme in dark mode", () => {
    const dark = read("src/styles/tokens.css").split(':root[data-theme="dark"]').slice(1).join("");
    expect(dark).toMatch(/--zc-tint: var\(--zc-color-accent-soft\);/);
    expect(dark).toMatch(/--zc-goldTint: var\(--zc-color-gold-soft\);/);
  });
  it("text on the accent colour uses the matching on accent colour", () => {
    for (const p of ["src/components/Paywall.jsx", "src/tabs/ZeroTab.jsx", "src/components/ShiftComparison.jsx"]) {
      expect(read(p), p).toMatch(/background: "var\(--zc-color-accent\)", color: "var\(--zc-color-on-accent\)"/);
    }
  });
  it("calendar days outside the month and the travel gold text meet 4.5:1", () => {
    expect(read("src/tabs/CalendarView.jsx")).not.toMatch(/#C4CDC7/);
    expect(read("src/tabs/TravelTab.jsx")).toMatch(/const GOLD_TEXT = "var\(--zc-color-gold-text\)"/);
  });
});

describe("44px targets", () => {
  it.each([
    ["src/tabs/CalendarView.jsx", /const arrowStyle = \{\s*width: 44,\s*height: 44,/],
    ["src/tabs/ZeroTab.jsx", /aria-label="Send" disabled=\{typing\} style=\{\{ width: 44, height: 44,/],
    ["src/tabs/ZeroTab.jsx", /aria-label="Ask Zero" style=\{\{ flex: 1, minWidth: 0, minHeight: 44,/],
    ["src/components/TimesheetExport.jsx", /aria-label="Close" data-dialog-close style=\{\{ width: 44, height: 44,/],
    ["src/components/ShiftComparison.jsx", /aria-label="Close" data-dialog-close style=\{\{ width: 44, height: 44,/],
    ["src/components/Paywall.jsx", /aria-label="Close" data-dialog-close style=\{\{ position: "absolute", top: 8, right: 8, width: 44, height: 44,/],
    ["src/components/AuthScreen.jsx", /const linkBtn = \{\s*minHeight: 44,/],
  ])("%s", (p, re) => {
    expect(read(p)).toMatch(re);
  });
});
