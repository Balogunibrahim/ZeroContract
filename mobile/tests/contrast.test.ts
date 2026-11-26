// WCAG AA contrast for every text/background pair the components use, in
// both themes: 4.5:1 for text, 3:1 for borders and focus rings.
import { colors, type SemanticColors } from "@/theme/tokens";

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

type Key = keyof SemanticColors;
const TEXT: [Key, Key][] = [
  ["text", "bg"], ["text", "surface"], ["text", "surfaceSunken"], ["textMuted", "bg"], ["textMuted", "surface"],
  ["accentText", "bg"], ["accentText", "surface"], ["accentText", "accentSoft"], ["onAccent", "accent"],
  ["danger", "dangerBg"], ["danger", "surface"], ["success", "successBg"], ["warning", "warningBg"], ["info", "infoBg"],
  ["goldText", "goldSoft"], ["onHero", "hero"], ["onHeroMuted", "hero"],
];
const NON_TEXT: [Key, Key][] = [["borderStrong", "surface"], ["focus", "surface"], ["danger", "surface"]];

describe.each(["light", "dark"] as const)("%s theme contrast", (scheme) => {
  const c = colors[scheme];
  it.each(TEXT)("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(ratio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT)("%s on %s is at least 3:1", (fg, bg) => {
    expect(ratio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });
});
