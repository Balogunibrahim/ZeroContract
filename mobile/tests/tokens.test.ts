// The native palette must match the web design tokens exactly
// (src/styles/tokens.css is the source of truth).
import { readFileSync } from "fs";
import { join } from "path";
import { colors, palette } from "@/theme/tokens";

const css = readFileSync(join(__dirname, "../../src/styles/tokens.css"), "utf8");

function block(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = new RegExp(`${selector.replace(/[[\]"=]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g");
  for (const m of css.matchAll(re)) {
    for (const d of (m[1] ?? "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  }
  return out;
}

const root = block(":root");
const dark = { ...root, ...block(':root[data-theme="dark"]') };

function resolve(vars: Record<string, string>, name: string): string {
  let v = vars[name];
  for (let i = 0; v && i < 5; i++) {
    const ref = v.match(/^var\((--[\w-]+)\)$/);
    if (!ref) break;
    v = vars[ref[1]!];
  }
  if (!v) throw new Error(`${name} not found in tokens.css`);
  return v.toLowerCase();
}

const toCss = (key: string) => `--zc-color-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

describe("design tokens match the web app", () => {
  it("palette", () => {
    const map: Record<string, string> = {
      green950: "--zero-green-950", green900: "--zero-green-900", green700: "--zero-green-700", green500: "--zero-green-500",
      green100: "--zero-green-100", green50: "--zero-green-50", gold500: "--zero-gold-500", gold100: "--zero-gold-100",
      gold700: "--zero-gold-700", cream: "--zero-cream", white: "--zero-white", charcoal: "--zero-charcoal",
      muted: "--zero-muted", border: "--zero-border", danger: "--zero-danger", dangerBg: "--zero-danger-bg",
      success: "--zero-success", successBg: "--zero-success-bg",
    };
    for (const [key, cssName] of Object.entries(map)) {
      expect([key, palette[key as keyof typeof palette]]).toEqual([key, resolve(root, cssName)]);
    }
    expect(palette.brand).toBe(resolve(root, "--zc-black")); // #0b3d2e, the web theme colour
  });

  it.each(["light", "dark"] as const)("%s semantic colours", (scheme) => {
    const vars = scheme === "light" ? root : dark;
    for (const [key, value] of Object.entries(colors[scheme])) {
      expect([key, value.toLowerCase()]).toEqual([key, resolve(vars, toCss(key))]);
    }
  });
});
