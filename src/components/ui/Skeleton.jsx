import { cx } from "./cx";

/**
 * Placeholder block while content loads. Decorative, so hidden from screen
 * readers; wrap a loading region in aria-busy="true" instead.
 * variant: "text" | "block" | "circle". `lines` repeats text rows.
 */
export function Skeleton({ variant = "block", width, height, lines = 1, className, style }) {
  if (variant === "text" && lines > 1) {
    return (
      <span aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: "var(--zc-space-2)", width }}>
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className="zc-skeleton zc-skeleton--text" style={{ width: i === lines - 1 ? "60%" : "100%" }} />
        ))}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx("zc-skeleton", variant === "text" && "zc-skeleton--text", variant === "circle" && "zc-skeleton--circle", className)}
      style={{ width, height: height ?? (variant === "text" ? undefined : 16), ...style }}
    />
  );
}

/** Spinning loader with an accessible label. */
export function Spinner({ size = 32, label = "Loading", className }) {
  return (
    <span role="status" className={className} style={{ display: "inline-flex" }}>
      <span className="zc-spinner-ui" style={{ width: size, height: size }} aria-hidden="true" />
      <span className="zc-sr-only">{label}</span>
    </span>
  );
}

/** Full screen loading state. */
export function LoadingScreen({ label = "Loading" }) {
  return (
    <div className="zc-loading-screen" aria-busy="true">
      <Spinner size={36} label={label} />
      <p className="zc-eyebrow" aria-hidden="true">{label}</p>
    </div>
  );
}
