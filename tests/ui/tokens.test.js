// ZC 030: design tokens. Reads src/styles/tokens.css directly.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Collect `--name: value` declarations per selector block.
function block(selector) {
  const vars = {};
  const re = new RegExp(selector.replace(/[[\]"()]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "g");
  let m;
  while ((m = re.exec(css))) {
    // First definition wins: later @media blocks (breakpoints, reduced motion)
    // are overrides, not the defaults.
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) if (!(d[1] in vars)) vars[d[1]] = d[2].trim();
  }
  return vars;
}
const light = block(":root");
const dark = block(':root[data-theme="dark"]');

function resolve(name, theme) {
  let v = (theme === "dark" && dark[name]) || light[name];
  for (let i = 0; i < 5 && v && v.startsWith("var("); i++) {
    const ref = v.slice(4, -1).trim();
    v = (theme === "dark" && dark[ref]) || light[ref];
  }
  return v;
}

const lum = (hex) => {
  const c = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("palette matches the UI spec", () => {
  it.each([
    ["--zero-green-950", "#09261f"], ["--zero-green-900", "#0e342b"], ["--zero-green-700", "#175447"],
    ["--zero-green-500", "#2d7664"], ["--zero-green-100", "#e5f1ed"], ["--zero-green-50", "#f3f8f6"],
    ["--zero-gold-500", "#d8a84e"], ["--zero-gold-100", "#f8eed8"], ["--zero-cream", "#f7f5ef"],
    ["--zero-white", "#ffffff"], ["--zero-charcoal", "#18201d"], ["--zero-muted", "#68736f"],
    ["--zero-border", "#dde4e0"], ["--zero-danger-bg", "#fbedec"], ["--zero-success-bg", "#eaf5ef"],
  ])("%s = %s", (name, value) => {
    expect(light[name]).toBe(value);
  });
});

describe("scales", () => {
  it("4px spacing scale per spec", () => {
    expect([1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => light[`--zc-space-${n}`])).toEqual(
      ["4px", "8px", "12px", "16px", "20px", "24px", "32px", "40px", "48px"],
    );
  });
  it("radii per spec: card 20, control 14, small 10–12", () => {
    expect(light["--zc-radius-card"]).toBe("20px");
    expect(light["--zc-radius-control"]).toBe("14px");
    expect(light["--zc-radius-sm"]).toBe("10px");
    expect(light["--zc-radius-md"]).toBe("12px");
  });
  it("44px minimum touch target", () => {
    expect(light["--zc-touch"]).toBe("44px");
  });
  it("motion within 150–220ms", () => {
    expect([light["--zc-duration-fast"], light["--zc-duration-base"], light["--zc-duration-slow"]]).toEqual(["150ms", "200ms", "220ms"]);
  });
  it("reduced motion shortens every duration", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{[^}]*--zc-duration-fast:\s*1ms/);
  });
});

describe("light/dark parity", () => {
  it("every semantic colour has a dark value", () => {
    const semantic = Object.keys(light).filter((k) => k.startsWith("--zc-color-"));
    expect(semantic.length).toBeGreaterThan(25);
    const missing = semantic.filter((k) => !(k in dark) && !["--zc-color-on-hero", "--zc-color-on-hero-muted"].includes(k));
    expect(missing).toEqual([]);
  });

  it("legacy names used by existing screens are all still defined", () => {
    for (const k of ["--zc-bg", "--zc-ink", "--zc-inkSoft", "--zc-label", "--zc-card", "--zc-border", "--zc-line", "--zc-danger", "--zc-black", "--zc-navy", "--zc-brand", "--zc-deep", "--zc-gold", "--zc-tint", "--zc-goldTint", "--zc-subtle", "--zc-nav"]) {
      expect(light[k], k).toBeTruthy();
    }
  });
});

describe("contrast (WCAG AA) in both themes", () => {
  const pairs = [
    ["--zc-color-text", "--zc-color-bg", 4.5],
    ["--zc-color-text", "--zc-color-surface", 4.5],
    ["--zc-color-text-muted", "--zc-color-bg", 4.5],
    ["--zc-color-text-muted", "--zc-color-surface", 4.5],
    ["--zc-color-on-accent", "--zc-color-accent", 4.5],
    ["--zc-color-accent-text", "--zc-color-bg", 4.5],
    ["--zc-color-accent-text", "--zc-color-accent-soft", 4.5],
    ["--zc-color-success", "--zc-color-success-bg", 4.5],
    ["--zc-color-danger", "--zc-color-danger-bg", 4.5],
    ["--zc-color-warning", "--zc-color-warning-bg", 4.5],
    ["--zc-color-on-hero", "--zc-color-hero", 4.5],
    ["--zc-color-on-hero-muted", "--zc-color-hero", 4.5],
    ["--zc-color-gold", "--zc-color-hero", 4.5],
    ["--zc-color-border-strong", "--zc-color-surface", 3], // form control boundary
  ];
  for (const theme of ["light", "dark"]) {
    it.each(pairs)(`${theme}: %s on %s ≥ %d:1`, (fg, bg, min) => {
      const a = resolve(fg, theme);
      const b = resolve(bg, theme);
      expect(contrast(a, b), `${a} on ${b}`).toBeGreaterThanOrEqual(min);
    });
  }
});
