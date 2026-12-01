// Zero Contract design tokens for the native app.
// Mirrors src/styles/tokens.css (web source of truth). A test compares
// every colour here with the CSS file, so the two cannot drift apart.

export const palette = {
  green950: "#09261f",
  green900: "#0e342b",
  green700: "#175447",
  green500: "#2d7664",
  green100: "#e5f1ed",
  green50: "#f3f8f6",
  gold500: "#d8a84e",
  gold100: "#f8eed8",
  gold700: "#8a6516",
  cream: "#f7f5ef",
  white: "#ffffff",
  charcoal: "#18201d",
  muted: "#68736f",
  border: "#dde4e0",
  danger: "#a8403e",
  dangerBg: "#fbedec",
  success: "#276e50",
  successBg: "#eaf5ef",
  /** Brand green used for the app icon, splash and web theme colour. */
  brand: "#0b3d2e",
} as const;

export type ColorScheme = "light" | "dark";

export type SemanticColors = {
  bg: string;
  surface: string;
  surfaceSunken: string;
  surfaceTint: string;
  text: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentHover: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  gold: string;
  goldSoft: string;
  goldText: string;
  success: string;
  successBg: string;
  danger: string;
  dangerBg: string;
  warning: string;
  warningBg: string;
  info: string;
  infoBg: string;
  focus: string;
  overlay: string;
  hero: string;
  onHero: string;
  onHeroMuted: string;
  skeleton: string;
  nav: string;
};

export const colors: Record<ColorScheme, SemanticColors> = {
  light: {
    bg: palette.cream,
    surface: palette.white,
    surfaceSunken: "#efede6",
    surfaceTint: palette.green50,
    text: palette.charcoal,
    textMuted: palette.muted,
    border: palette.border,
    borderStrong: "#85918b",
    accent: palette.green700,
    accentHover: palette.green900,
    onAccent: palette.white,
    accentText: palette.green700,
    accentSoft: palette.green100,
    gold: palette.gold500,
    goldSoft: palette.gold100,
    goldText: palette.gold700,
    success: palette.success,
    successBg: palette.successBg,
    danger: palette.danger,
    dangerBg: palette.dangerBg,
    warning: palette.gold700,
    warningBg: palette.gold100,
    info: palette.green700,
    infoBg: palette.green100,
    focus: palette.green500,
    overlay: "rgba(9, 38, 31, 0.55)",
    hero: palette.green900,
    onHero: palette.white,
    onHeroMuted: "#a9c9bd",
    skeleton: "#e9e6dd",
    nav: "rgba(247, 245, 239, 0.94)",
  },
  dark: {
    bg: "#0b1411",
    surface: "#131e1a",
    surfaceSunken: "#0f1915",
    surfaceTint: "#16241f",
    text: "#ecf1ee",
    textMuted: "#a3b2ab",
    border: "#24322c",
    borderStrong: "#5c6d66",
    accent: "#63c6a0",
    accentHover: "#7dd3b1",
    onAccent: "#07120e",
    accentText: "#63c6a0",
    accentSoft: "#17302a",
    gold: "#e2b65e",
    goldSoft: "#2a2213",
    goldText: "#e2b65e",
    success: "#6fd3a3",
    successBg: "#11281f",
    danger: "#f08a86",
    dangerBg: "#2a1716",
    warning: "#e2b65e",
    warningBg: "#2a2213",
    info: "#63c6a0",
    infoBg: "#17302a",
    focus: "#63c6a0",
    overlay: "rgba(0, 0, 0, 0.6)",
    hero: "#0e342b",
    onHero: palette.white,
    onHeroMuted: "#a9c9bd",
    skeleton: "#1c2924",
    nav: "rgba(11, 20, 17, 0.94)",
  },
};

/**
 * Fixed overlays on the deep green hero surface and the toast, identical
 * in both themes (web: .zc-btn--on-hero, .zc-skeleton--on-hero, .zc-toast--danger).
 */
export const heroOverlay = {
  border: "rgba(255, 255, 255, 0.35)",
  skeleton: "rgba(255, 255, 255, 0.12)",
  dangerIcon: "#f6b0ad",
} as const;

/**
 * Take home split bar on the hero card (web .zc-split__seg--*). The web's
 * student loan segment is lilac; the app uses sand instead (no purple).
 */
export const splitColors = {
  home: "#6fd3a8",
  tax: "#f08a7e",
  ni: palette.gold500,
  loan: "#e8dcc0",
  pension: "#7cc8d8",
} as const;

/** Font family names as registered by expo-font in the root layout. */
export const fonts = {
  displayMedium: "SpaceGrotesk_500Medium",
  displaySemibold: "SpaceGrotesk_600SemiBold",
  displayBold: "SpaceGrotesk_700Bold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemibold: "Inter_600SemiBold",
  bodyBold: "Inter_700Bold",
} as const;

/** Mobile sizes: the lower end of each web clamp() range. */
export const fontSize = {
  display: 36,
  h1: 28,
  h2: 22,
  h3: 18,
  bodyLg: 17,
  body: 16,
  small: 14,
  micro: 12,
} as const;

export const lineHeight = { tight: 1.1, snug: 1.3, body: 1.5 } as const;

/** 4px base grid, same steps as --zc-space-*. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const pageX = 20;
export const sectionGap = 28;

export const radius = { xs: 6, sm: 10, md: 12, control: 14, card: 20, sheet: 24, pill: 999 } as const;

/** Minimum touch target (--zc-touch). */
export const touch = 44;

export const duration = { fast: 150, base: 200, slow: 220 } as const;

/** Control heights (web: .zc-btn, .zc-btn--lg, .zc-input). */
export const control = { height: touch, heightLg: 52, input: 52, badge: 24 } as const;

/**
 * Elevation. The web uses surface contrast first and shadows only for
 * floating things; same here. iOS uses shadow*, Android uses elevation.
 */
export const shadow = {
  float: { shadowColor: palette.green950, shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  primary: { shadowColor: palette.green700, shadowOpacity: 0.35, shadowRadius: 11, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  sheet: { shadowColor: palette.green950, shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: -8 }, elevation: 16 },
} as const;
