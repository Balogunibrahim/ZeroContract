// Mobile bottom navigation height (8 Oct 2026). The bar is the item row
// plus the device's bottom inset, and nothing else. The inset is read once
// (--zc-safe-bottom) and capped, so a browser reporting a much larger value
// can't stretch the bar; the page reserves the same space with padding.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";

const ui = readFileSync(resolve(cwd(), "src/styles/ui.css"), "utf8");
const tokens = readFileSync(resolve(cwd(), "src/styles/tokens.css"), "utf8");
const rule = (sel) => {
  const re = new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`);
  const m = ui.match(re);
  return m ? m[2] : "";
};

describe("mobile bottom navigation", () => {
  it("the bar is height auto, capped at the row plus the safe area, padded by the safe area only", () => {
    const nav = rule(".zc-nav");
    expect(nav).toMatch(/position: fixed/);
    expect(nav).toMatch(/height: auto/);
    expect(nav).toMatch(/max-height: calc\(var\(--zc-nav-height\) \+ var\(--zc-safe-bottom\)\)/);
    expect(nav).toMatch(/padding-bottom: var\(--zc-safe-bottom\)/);
    expect(nav).not.toMatch(/min-height|100vh|100dvh|100svh|flex(-grow)?:\s*1|height:\s*100%/);
  });

  it("the item row has a fixed height and no vertical padding; items are 56px targets", () => {
    const list = rule(".zc-nav__list");
    expect(list).toMatch(/height: var\(--zc-nav-height\)/);
    expect(list).toMatch(/padding: 0 /);
    expect(list).toMatch(/align-items: center/);
    expect(rule(".zc-nav__item")).toMatch(/height: 56px/);
    expect(tokens).toMatch(/--zc-nav-height: 60px/);
  });

  it("the safe area is the device inset, capped at 34px (iPhone home indicator)", () => {
    expect(tokens).toMatch(/--zc-safe-bottom: min\(env\(safe-area-inset-bottom, 0px\), 34px\)/);
    // 60px row + 34px inset = 94px on an iPhone; 60px with no inset.
  });

  it("pages reserve the nav's space with their own padding, using the same values", () => {
    expect(rule(".zc-page")).toMatch(/padding: [^;]*calc\(var\(--zc-nav-height\) \+ var\(--zc-space-8\) \+ var\(--zc-safe-bottom\)\)/);
    expect(ui).not.toMatch(/\.zc-nav\s*\{[^}]*margin/);
  });

  it("the desktop sidebar keeps its own sizing", () => {
    expect(ui).toMatch(/\.zc-nav--rail \{ max-height: none; \}/);
    expect(ui).toMatch(/\.zc-nav--rail \.zc-nav__list \{ height: auto; \}/);
    expect(ui).toMatch(/\.zc-nav--rail \.zc-nav__item \{ height: auto; \}/);
  });
});
