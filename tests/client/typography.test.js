// ZC 031: money and hours use tabular numerals, and every heading uses one
// of the shared type roles (docs/design/typography.md).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.jsx$/.test(n) ? [p] : [];
});
// Own stylesheets: the marketing page and the printable timesheet.
const OUT_OF_SCOPE = ["src/components/Landing.jsx", "src/components/TimesheetExport.jsx"];
const app = files(join(root, "src")).map((p) => relative(root, p)).filter((p) => !OUT_OF_SCOPE.includes(p));

describe("tabular numerals", () => {
  const css = read("src/index.css");
  it("are the default for the whole app", () => {
    expect(css).toMatch(/:root\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });
  it("reach buttons and form fields, which don't inherit fonts by default", () => {
    expect(css).toMatch(/button,\s*input,\s*select,\s*textarea\s*\{[^}]*font-variant-numeric:\s*inherit/);
  });
  it("nothing switches them off", () => {
    for (const p of [...app, "src/index.css", "src/styles/ui.css", "src/styles/tokens.css"]) {
      expect(read(p), p).not.toMatch(/proportional-nums|fontVariantNumeric:\s*["']normal|font-variant-numeric:\s*normal/);
    }
  });
});

describe("headings use the type roles", () => {
  const ROLES = /className="(zc-h1|zc-h2|zc-h3|zc-eyebrow|zc-field__label|zc-week__label|zc-takehome__scope)\b/;
  it("every heading has a role class and no inline font size", () => {
    const bad = [];
    for (const p of app) {
      for (const m of read(p).matchAll(/<h[1-6]\b[^>]*>/g)) {
        if (!ROLES.test(m[0]) || /fontSize|fontFamily/.test(m[0])) bad.push(`${p}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("each page title is a zc-h1", () => {
    for (const [p, title] of [["src/tabs/HomeTab.jsx", null], ["src/tabs/PlannerTab.jsx", "Work"], ["src/tabs/MoneyTab.jsx", "Money"], ["src/tabs/ZeroTab.jsx", "Zero"], ["src/tabs/ProfileTab.jsx", "Settings"]]) {
      const src = read(p);
      expect(src, p).toMatch(/<h1 className="zc-h1"/);
      if (title) expect(src, p).toMatch(new RegExp(`<h1 className="zc-h1"[^>]*>${title}</h1>`));
    }
    expect(read("src/components/brand.jsx")).toMatch(/<h1 className="zc-h1"/); // Travel
  });

  it("the old one off title sizes are gone", () => {
    for (const p of ["src/tabs/ZeroTab.jsx", "src/tabs/ProfileTab.jsx", "src/tabs/CalendarView.jsx", "src/components/brand.jsx"]) {
      expect(read(p), p).not.toMatch(/clamp\(28px|fontSize: 26\b|fontSize: 20, fontWeight: 700/);
    }
  });

  it("dialog titles are zc-h2", () => {
    expect(read("src/components/ShiftComparison.jsx")).toMatch(/<h2 id=\{titleId\} className="zc-h2">Compare shifts<\/h2>/);
    expect(read("src/tabs/ProfileTab.jsx")).toMatch(/<h2 id=\{titleId\} className="zc-h2"[^>]*>\{title\}<\/h2>/);
    expect(read("src/components/ui/Overlay.jsx")).toMatch(/<h2 className="zc-h2"/);
  });
});
