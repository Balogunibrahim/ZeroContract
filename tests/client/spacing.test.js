// ZC 032: spacing, radii and shadows come from the design tokens
// (src/styles/tokens.css, docs/design/spacing.md).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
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
const tokens = read("src/styles/tokens.css");

/** Every `key: value` in the app's inline styles, with its location. */
function styleValues(keyPattern) {
  const out = [];
  for (const p of app) {
    for (const m of read(p).matchAll(new RegExp(`\\b(${keyPattern}):\\s*("[^"]*"|'[^']*'|-?\\d+(?:\\.\\d+)?)`, "g"))) {
      out.push({ where: `${p}: ${m[0]}`, value: m[2].replace(/^["']|["']$/g, "") });
    }
  }
  return out;
}
// A raw length that should have been a token. Values under 4px are optical
// nudges (a 2px gap between a label and its value) and stay as they are.
const rawLengths = (v) => [...v.replace(/\b(?:var|env)\([^()]*\)/g, "").matchAll(/(-?\d+(?:\.\d+)?)(px|rem)?/g)]
  .map(([, n, unit]) => Math.abs(Number(n)) * (unit === "rem" ? 16 : 1))
  .filter((px) => px >= 4);

describe("tokens", () => {
  it("define the spacing scale, radii and shadows from the spec", () => {
    for (const [n, px] of [[1, 4], [2, 8], [3, 12], [4, 16], [5, 20], [6, 24], [8, 32], [10, 40], [12, 48]]) {
      expect(tokens).toMatch(new RegExp(`--zc-space-${n}: ${px}px;`));
    }
    for (const t of ["xs", "sm", "md", "control", "card", "sheet", "pill"]) expect(tokens).toMatch(new RegExp(`--zc-radius-${t}:`));
    for (const t of ["float", "sheet", "primary", "knob", "nav"]) expect(tokens).toMatch(new RegExp(`--zc-shadow-${t}:`));
  });
  it("the sheet shadow has a dark theme value", () => {
    expect(tokens.split(':root[data-theme="dark"]')[1]).toMatch(/--zc-shadow-sheet:/);
  });
});

describe("inline styles use the tokens", () => {
  it("padding, margin and gap", () => {
    const bad = styleValues("(?:padding|margin)(?:Top|Bottom|Left|Right|Inline|Block)?|gap|rowGap|columnGap")
      .filter(({ value }) => rawLengths(value).length).map((x) => x.where);
    expect(bad).toEqual([]);
  });
  it("corner radius (circles and square corners excepted)", () => {
    const bad = styleValues("borderRadius").filter(({ value }) => value !== "50%" && rawLengths(value.replace(/\b3px\b/g, "")).length).map((x) => x.where);
    expect(bad).toEqual([]);
  });
  it("shadows", () => {
    const bad = styleValues("boxShadow").filter(({ value }) => value !== "none" && !/^var\(--zc-shadow-[a-z]+\)$/.test(value)).map((x) => x.where);
    expect(bad).toEqual([]);
  });
});

describe("page containers", () => {
  it("Settings and Travel use the shared page layout", () => {
    for (const p of ["src/tabs/ProfileTab.jsx", "src/tabs/TravelTab.jsx"]) {
      expect(read(p), p).toMatch(/<Page size="narrow">/);
      expect(read(p), p).not.toMatch(/maxWidth: 560/);
    }
  });
  it("the unused legacy stylesheet is gone", () => {
    expect(existsSync(join(root, "src/greenbar.css"))).toBe(false);
  });
});
