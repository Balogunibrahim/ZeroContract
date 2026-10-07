// ZC 131: loading and busy states. No flash of a spinner on quick loads,
// placeholders that match the loaded layout, and actions that show they're
// running until they finish.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const css = read("src/styles/ui.css");

describe("spinners", () => {
  it("only appear after 300ms, so quick loads don't flash one", () => {
    expect(css).toMatch(/\.zc-loading-screen > \*, \.zc-delayed-in \{ animation: zc-fade-in [^;]+ 300ms both; \}/);
    expect(read("src/app/StatusViews.jsx")).toMatch(/className="zc-delayed-in"/);
  });
});

describe("placeholders", () => {
  it("text shaped placeholders hide their sample text and pulse", () => {
    expect(css).toMatch(/\.zc-skel-text, \.zc-skel-text \* \{ color: transparent !important; \}/);
    expect(css).toMatch(/\.zc-skel-text \{[^}]*animation: zc-pulse/);
  });
  it("respect reduced motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.zc-skeleton, \.zc-skel-text, \.zc-skel-block \{ animation: none; \}/);
  });
  it("on the dark hero card they use the light tint (rule comes after the base)", () => {
    expect(css.indexOf(".zc-skel-block--on-hero { background")).toBeGreaterThan(-1);
    expect(css.indexOf(".zc-card--hero .zc-skel-text, .zc-skel-block--on-hero")).toBeGreaterThan(css.indexOf(".zc-skel-block { display: block"));
  });
});

describe("actions stay busy until they finish", () => {
  const editor = read("src/features/shifts/useShiftEditor.js");
  it("deleting from the details sheet keeps it open and busy, and closes only on success", () => {
    expect(editor).toMatch(/remove: async \(s\) => \{\s*setDetailBusy\(true\);\s*const error = await remove\(s\.id\);\s*setDetailBusy\(false\);\s*if \(!error\) setDetailId\(null\);/);
    expect(editor).toMatch(/return error \|\| null;/);
    const details = read("src/components/work/ShiftDetails.jsx");
    expect(details).toContain('variant="danger" loading={busy} onClick={() => onDelete(shift)}>{busy ? "Deleting…" : "Delete shift"}');
    expect(details).toContain('variant="tertiary" disabled={busy} onClick={() => setConfirming(false)}>Keep it');
  });
  it("deleting from the Work list waits for the delete before closing", () => {
    const work = read("src/tabs/PlannerTab.jsx");
    expect(work).toMatch(/setDeleting\(true\);\s*await onDelete\(confirmDelete\.id\);\s*setDeleting\(false\);\s*setConfirmDelete\(null\);/);
    expect(work).toMatch(/onClose=\{\(\) => !deleting && setConfirmDelete\(null\)\}/);
    expect(work).toMatch(/loading=\{deleting\} onClick=\{confirmDeleteNow\}>\{deleting \? "Deleting…" : "Delete shift"\}/);
  });
  it("opening billing shows progress and ignores repeat taps", () => {
    const billing = read("src/features/billing/useBilling.js");
    expect(billing).toMatch(/if \(billingBusy\) return;\s*setBillingBusy\(true\);/);
    expect(read("src/tabs/ProfileTab.jsx")).toMatch(/billingBusy \? "Opening billing…" : "Manage or cancel your subscription"/);
  });
  it("returning from checkout says Zero+ is being confirmed while it polls", () => {
    expect(read("src/features/billing/useBilling.js")).toMatch(/notifyAfterCheckout\("Payment received\. Confirming your Zero\+…"\);\s*const poll/);
  });
  it("existing busy states are still in place", () => {
    expect(read("src/components/AddShiftForm.jsx")).toMatch(/loading=\{estBusy\}/);
    expect(read("src/components/AddShiftForm.jsx")).toMatch(/raised loading=\{saving\}/);
    expect(read("src/components/PostcodeLookup.jsx")).toMatch(/loading=\{state\.status === "searching"\}/);
    expect(read("src/components/PayslipChecker.jsx")).toMatch(/Reading your payslip…/);
    expect(read("src/components/Paywall.jsx")).toMatch(/Starting checkout…/);
  });
});
