// Brand guard: no purple anywhere in the native palette, and the core
// brand colours are present exactly as specified.
import { colors, palette, splitColors } from "@/theme/tokens";

function hue(hex: string): { h: number; s: number } | null {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)) };
}

const all = [...Object.values(palette), ...Object.values(colors.light), ...Object.values(colors.dark), ...Object.values(splitColors)];

it("no purple or violet colour (hue 250 to 330) in the palette", () => {
  const purple = all.filter((c) => {
    const v = hue(c);
    return v && v.s > 0.15 && v.h >= 250 && v.h <= 330;
  });
  expect(purple).toEqual([]);
});

it("keeps the specified brand colours", () => {
  expect(palette).toMatchObject({
    brand: "#0b3d2e",
    green950: "#09261f",
    green900: "#0e342b",
    green700: "#175447",
    green500: "#2d7664",
    gold500: "#d8a84e",
    cream: "#f7f5ef",
  });
});
