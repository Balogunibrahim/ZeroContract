import { cx } from "./cx";

/**
 * Surface for grouped content. Use selectively (spec: not every element is
 * a card). variant: "default" (white, hairline border) | "tint" (soft green)
 * | "hero" (deep green, for the one dominant block on a screen) | "plain".
 * padding: "default" | "compact" | "flush".
 * Pass onClick to make the whole card a button (keyboard accessible).
 */
export function Card({ variant = "default", padding = "default", as, onClick, className, children, ...rest }) {
  const classes = cx(
    "zc-card",
    variant !== "default" && `zc-card--${variant}`,
    padding !== "default" && `zc-card--${padding}`,
    onClick && "zc-card--interactive",
    className,
  );
  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick} {...rest}>
        {children}
      </button>
    );
  }
  const Tag = as || "div";
  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * One headline number with its label, e.g. "THIS WEEK / £312.40 / 24.5h".
 * `value` is usually a <MoneyDisplay/>. `badge` sits beside the value.
 */
export function StatCard({ label, value, caption, badge, variant = "default", padding, onClick, className }) {
  return (
    <Card variant={variant} padding={padding} onClick={onClick} className={className}>
      <div className="zc-stat">
        <p className="zc-eyebrow">{label}</p>
        <div className="zc-stat__value">
          {value}
          {badge}
        </div>
        {caption && <p className="zc-stat__caption">{caption}</p>}
      </div>
    </Card>
  );
}
