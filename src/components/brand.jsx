// Brand components for the existing screens (ZC 003: moved out of theme so
// that file holds only constants and helpers, which keeps React Fast
// Refresh working). Styles resolve to the design tokens via theme.js.
import { COLORS, FONTS } from "../theme";

// A small uppercase, letter-spaced label (e.g. "EARNED SO FAR")
const labelStyle = {
  fontFamily: FONTS.body,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 1.5,
  textTransform: "uppercase",
  color: COLORS.label,
  margin: 0,
};

// The small grey/green label that sits above every page title
export function ScreenLabel({ children }) {
  return (
    <p style={{ ...labelStyle, color: COLORS.brand, marginBottom: 4 }}>
      {children}
    </p>
  );
}

// The big page title — clean, bold, no more 3D extrude
export function DisplayHeader({ children }) {
  return (
    <h1
      style={{
        fontFamily: FONTS.display,
        fontWeight: 700,
        fontSize: "clamp(28px, 7.5vw, 38px)",
        lineHeight: 1.05,
        letterSpacing: "-0.02em",
        color: COLORS.ink,
        margin: "6px 0 20px",
      }}
    >
      {children}
    </h1>
  );
}

// The Zero Contract logo mark — the real-rate gauge.
// `dark` renders the on-forest variant: mint→gold gradient, gold arrow.
export function LogoMark({ size = 30, dark = false }) {
  const gradId = dark ? "zc-logo-grad-dark" : "zc-logo-grad";
  const track = dark ? "rgba(255,255,255,.15)" : "#DDE7E1";
  const arrow = dark ? "#F0C766" : COLORS.deep;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <defs>
        <linearGradient
          id={gradId}
          x1="20"
          y1="80"
          x2="80"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor={dark ? "#5FE3A9" : COLORS.brand} />
          <stop offset="1" stopColor={dark ? "#F0C766" : COLORS.gold} />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="34" stroke={track} strokeWidth="12" />
      <circle
        cx="50"
        cy="50"
        r="34"
        stroke={`url(#${gradId})`}
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray="167 214"
        transform="rotate(-90 50 50)"
      />
      <path d="M50 40l9 11H41z" fill={arrow} />
      <rect x="46.5" y="49" width="7" height="15" rx="3" fill={arrow} />
    </svg>
  );
}

// The full logo lockup: mark + wordmark.
// `dark` = light text with gold "Contract", for forest-green surfaces.
export function LogoLockup({ size = 28, dark = false }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <LogoMark size={size} dark={dark} />
      <span
        style={{
          fontFamily: FONTS.display,
          fontWeight: 700,
          fontSize: size * 0.56,
          letterSpacing: "-0.01em",
          color: dark ? COLORS.bg : COLORS.ink,
        }}
      >
        Zero
        <span style={{ color: dark ? COLORS.gold : COLORS.brand }}>
          Contract
        </span>
      </span>
    </div>
  );
}
