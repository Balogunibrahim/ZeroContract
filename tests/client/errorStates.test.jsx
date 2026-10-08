// ZC 132: no important error is swallowed, and retries exist where they help.
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { ErrorBoundary, ScreenCrashed, AppCrashed } from "../../src/app/ErrorBoundary.jsx";
import { Toast } from "../../src/components/ui/Toast.jsx";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("a crash while drawing shows a way forward, not a blank page", () => {
  it("the boundary switches to its fallback after an error, and can reset", () => {
    expect(ErrorBoundary.getDerivedStateFromError(new Error("boom"))).toEqual({ error: expect.any(Error) });
    const fallback = vi.fn(() => "fallback");
    const b = new ErrorBoundary({ fallback, children: "content" });
    expect(b.render()).toBe("content");
    b.state = { error: new Error("boom") };
    expect(b.render()).toBe("fallback");
    expect(fallback).toHaveBeenCalledWith({ reset: b.reset });
  });
  it("a screen crash offers Try again and Go to Home; navigation stays", () => {
    const t = text(renderToStaticMarkup(<ScreenCrashed onRetry={() => {}} onHome={() => {}} />));
    expect(t).toContain("This screen couldn't load");
    expect(t).toContain("Your shifts are safe.");
    expect(t).toContain("Try again");
    expect(t).toContain("Go to Home");
  });
  it("an app crash offers Reload", () => {
    const html = renderToStaticMarkup(<AppCrashed />);
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain("Reload");
  });
  it("is wired around the app and around each screen (reset by switching screens)", () => {
    expect(read("src/main.jsx")).toMatch(/<ErrorBoundary fallback=\{\(\) => <AppCrashed \/>\}>\s*<App \/>\s*<\/ErrorBoundary>/);
    expect(read("src/App.jsx")).toMatch(/<ErrorBoundary key=\{activeTab\} fallback=\{\(\{ reset \}\) => <ScreenCrashed onRetry=\{reset\}/);
  });
});

describe("failed changes offer a retry", () => {
  it("toasts can carry an action button", () => {
    const html = renderToStaticMarkup(<Toast tone="danger" action={{ label: "Try again", run: () => {} }} onClose={() => {}}>Couldn't delete that shift.</Toast>);
    expect(html).toMatch(/class="zc-toast__action"[^>]*>Try again</);
  });
  it("toast actions are 44px and keyboard visible", () => {
    const css = read("src/styles/ui.css");
    expect(css).toMatch(/\.zc-toast__action \{[^}]*min-height: var\(--zc-touch\)/);
    expect(css).toMatch(/\.zc-toast__action:focus-visible/);
  });
  it("delete, paid and refresh failures pass a retry", () => {
    const editor = read("src/features/shifts/useShiftEditor.js");
    expect(editor).toMatch(/notify\(error, ERROR_MS, \{ label: "Try again", run: \(\) => remove\(id\) \}\)/);
    expect(editor).toMatch(/notify\(error, ERROR_MS, \{ label: "Try again", run: \(\) => togglePaid\(s\) \}\)/);
    expect(editor).toMatch(/const refreshAction = \{ label: "Refresh", run: \(\) => shiftData\.refresh\(\) \}/);
    expect((editor.match(/REFRESH_ERROR, ERROR_MS, refreshAction/g) || []).length).toBe(3);
  });
  it("the toast runs the action and closes", () => {
    const notice = read("src/app/useNotice.js");
    expect(notice).toMatch(/const runAction = \(\) => \{\s*const run = state\.action\?\.run;\s*clear\(\);\s*if \(run\) run\(\);/);
    expect(read("src/App.jsx")).toMatch(/action=\{notice\.action && \{ label: notice\.action\.label, run: notice\.runAction \}\}/);
  });
});

describe("errors that used to be swallowed", () => {
  it("a new employer that fails to save is reported (it used to look saved)", () => {
    const profile = read("src/features/profile/useProfile.js");
    expect(profile).toMatch(/const err = await save\(\{ settingsPatch: \{ employers: next \} \}\);\s*if \(err\) throw new Error/);
    expect(read("src/components/AddShiftForm.jsx")).toMatch(/setEmpErr\("Couldn't save that employer\. Try again\."\)/);
  });
  it("a settings switch that fails to save is put back and explained", () => {
    const p = read("src/tabs/ProfileTab.jsx");
    expect(p).toMatch(/if \(err\) setLocal\(\(prev\) => \(\{ \.\.\.prev, \.\.\.before \}\)\);/);
    expect(p).toMatch(/onClick=\{\(\) => toggleSetting\(\{ weeklySummary: !weeklyOn \}\)\}/);
    expect(p).toMatch(/onClick=\{\(\) => toggleSetting\(\{ travelAuto: !travelOn \}\)\}/);
    expect(p).toMatch(/\{settingErr && <p role="alert"/);
    expect(p).toMatch(/\{pushErr && <p role="alert"/);
  });
  it("Zero says when it answered from the device instead of the AI, and offers to ask again", () => {
    const z = read("src/tabs/ZeroTab.jsx");
    expect(z).toContain("Couldn't reach Zero just now, so this answer comes from the shifts on this device.");
    expect(z).toContain("You're offline, so this answer comes from the shifts on this device.");
    expect(z).toMatch(/retry: offlineNow \? null : q/);
    expect(z).toMatch(/onClick=\{\(\) => ask\(m\.retry\)\}>Ask Zero again/);
  });
  it("a print dialog that won't open says so and suggests CSV", () => {
    // ZC 175: printing moved to lib/timesheetDocument.js (shared with the single shift timesheet).
    const doc = read("src/lib/timesheetDocument.js");
    expect(doc).toMatch(/cleanup\(\);\s*onError\?\.\(\);/);
    const t = read("src/components/TimesheetExport.jsx");
    expect(t).toMatch(/\(\) => setExportErr\("Couldn't open the print dialog\. Try again, or save a CSV instead\."\)/);
    expect(t).toMatch(/\{exportErr && <p role="alert"/);
  });
});
