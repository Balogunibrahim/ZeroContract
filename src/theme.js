import { currencyCode, currencySymbol, setCurrency } from "./lib/currency";
// ============================================================
//  Zero Contract — theme helpers for existing screens (no components;
//  the brand components live in src/components/brand.jsx, ZC 003)
//  The design system lives in src/styles/tokens.css (tokens) and
//  src/components/ui (V2 components). Everything here resolves to
//  those tokens, so there is one source of truth. New screens should
//  use src/components/ui instead of these inline-style helpers.
// ============================================================

// Colours resolve to CSS variables (tokens.css) so light/dark switching
// keeps working. Legacy keys first; V2 semantic keys below.
export const COLORS = {
  bg: "var(--zc-bg)",
  ink: "var(--zc-ink)",
  inkSoft: "var(--zc-inkSoft)",
  label: "var(--zc-label)",
  card: "var(--zc-card)",
  border: "var(--zc-border)",
  line: "var(--zc-line)",
  black: "var(--zc-black)",
  navy: "var(--zc-navy)",
  danger: "var(--zc-danger)",
  brand: "var(--zc-brand)",
  deep: "var(--zc-deep)",
  gold: "var(--zc-gold)",
  tint: "var(--zc-tint)",
  goldTint: "var(--zc-goldTint)",
  // V2 semantic tokens (ZC 030)
  surface: "var(--zc-color-surface)",
  text: "var(--zc-color-text)",
  textMuted: "var(--zc-color-text-muted)",
  accent: "var(--zc-color-accent)",
  accentText: "var(--zc-color-accent-text)",
  accentSoft: "var(--zc-color-accent-soft)",
  hero: "var(--zc-color-hero)",
  onHero: "var(--zc-color-on-hero)",
  success: "var(--zc-color-success)",
  warning: "var(--zc-color-warning)",
};


// ---- Theme + currency runtime state -----------------------
export function applyTheme(pref) {
  const dark = pref === "dark" || (pref === "system" && typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (typeof document !== "undefined") document.documentElement.dataset.theme = dark ? "dark" : "light";
}

// Display currency lives in lib/currency.js (re-exported here for the
// existing screens).
export { setCurrency, currencySymbol };

export const FONTS = {
  // Space Grotesk for titles and big numbers; Inter + system stack for text
  display: "var(--zc-font-display)",
  body: "var(--zc-font-body)",
};

// Standard card (matches the V2 <Card>: surface + hairline border, no shadow)
export const cardStyle = {
  background: COLORS.card,
  border: `1px solid ${COLORS.border}`,
  borderRadius: "var(--zc-radius-card)",
};

// ---- Formatting helpers ----------------------------------

export function formatMoney(n) {
  return (Number(n) || 0).toLocaleString(undefined, {
    style: "currency",
    currency: currencyCode(),
  });
}

export function formatDate(iso, opts) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString(
    undefined,
    opts || { weekday: "short", month: "short", day: "numeric" }
  );
}
