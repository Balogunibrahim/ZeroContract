// ZC 033: V2 navigation and responsive app shell.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AppShell from "../../src/components/layout/AppShell.jsx";
import { PRIMARY, resolveScreen, navParent, documentTitle } from "../../src/app/navigation.js";
import { readFileSync } from "node:fs";

const noop = () => {};
const render = (screen, extra = {}) =>
  renderToStaticMarkup(
    <AppShell screen={screen} onNavigate={noop} firstName="baloo" {...extra}>
      <p>screen body</p>
    </AppShell>,
  );

describe("navigation model", () => {
  it("primary destinations are Home, Work, Money, Zero, Profile in that order", () => {
    expect(PRIMARY).toEqual(["home", "work", "money", "zero", "profile"]);
    const labels = [...render("home").matchAll(/zc-nav__label">([^<]+)</g)].map((m) => m[1]);
    expect(labels).toEqual(["Home", "Work", "Money", "Zero", "Profile"]);
  });
  it("Travel is not a primary destination but is still a reachable screen under Money", () => {
    expect(PRIMARY).not.toContain("travel");
    expect(resolveScreen("travel")).toBe("travel");
    expect(navParent("travel")).toBe("money");
  });
  it("old ids resolve to their V2 screen; unknown ids fall back to Home", () => {
    expect(resolveScreen("planner")).toBe("work");
    expect(resolveScreen("shifts")).toBe("work");
    expect(resolveScreen("nope")).toBe("home");
    expect(resolveScreen(undefined)).toBe("home");
    for (const id of PRIMARY) expect(resolveScreen(id)).toBe(id);
  });
  it("document titles", () => {
    expect(documentTitle("work")).toBe("Work · Zero Contract");
    expect(documentTitle("travel")).toBe("Travel · Zero Contract");
  });
  it("every Home insight target resolves to a real screen", () => {
    const src = readFileSync(new URL("../../src/lib/finance/home.js", import.meta.url), "utf8");
    const targets = [...src.matchAll(/target: "([a-zA-Z]+)"/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThan(3);
    for (const t of targets) expect(t === "addShift" || resolveScreen(t) === t).toBe(true);
  });
});

describe("app shell", () => {
  const html = render("home");

  it("has a skip link to a single focusable main landmark", () => {
    expect(html).toContain('<a class="zc-skip-link" href="#main-content">Skip to content</a>');
    expect(html.match(/<main /g)).toHaveLength(1);
    expect(html).toContain('<main id="main-content" class="zc-shell__main" tabindex="-1">');
    expect(html).toContain("screen body");
  });

  it("renders one navigation that is a bottom bar on mobile and a sidebar on desktop", () => {
    expect(html.match(/<nav /g)).toHaveLength(1);
    expect(html).toContain('class="zc-nav zc-nav--rail"');
    expect(html).toContain('class="zc-nav__brand"');
    expect(html.match(/class="zc-nav__item[^"]*"/g)).toHaveLength(5);
  });

  it("marks exactly the current destination", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>.*?Home</);
  });

  it("highlights Money while on the Travel page", () => {
    const t = render("travel");
    expect(t).toMatch(/aria-current="page"[^>]*>.*?Money</);
    expect(t).not.toMatch(/>Travel</);
  });

  it("profile is reachable from the mobile top bar and the nav", () => {
    expect(html).toContain('aria-label="Profile"');
    expect(html).toMatch(/zc-avatar-btn[^>]*>B</);
    const p = render("profile");
    expect(p.match(/aria-current="page"/g)).toHaveLength(2); // avatar ring + nav item
  });

  it("no fake notification bell", () => {
    expect(html).not.toMatch(/lucide-bell/);
  });

  it("shows a banner (offline notice) inside main above the screen", () => {
    const b = render("home", { banner: <div role="status">Offline</div> });
    expect(b.indexOf("Offline")).toBeGreaterThan(b.indexOf("<main"));
    expect(b.indexOf("Offline")).toBeLessThan(b.indexOf("screen body"));
  });
});
