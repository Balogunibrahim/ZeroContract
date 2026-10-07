import { currencyCode } from "../../lib/currency";
import { cx } from "./cx";
import { Badge } from "./Badge";
import { formatterFor, formatAmount } from "./format";

/**
 * A money figure. Tabular numerals; large sizes show pence smaller so the
 * pounds are instantly scannable.
 * size: "xl" (hero) | "lg" | "md" | "sm"
 * estimated: adds a visible "Estimate" label. Spec: estimated tax and take
 *   home must never look like confirmed figures.
 * wholePounds: round to the nearest pound and drop pence, for estimates
 *   (spec: no fake financial precision). Display only.
 * tone: "neutral" | "auto" (green positive, red negative) — colour is never
 *   the only signal: negatives always carry a minus, positives "+" when signed.
 */
export function MoneyDisplay({ amount, currency, size = "lg", estimated = false, wholePounds = false, signed = false, tone = "neutral", className }) {
  const code = currency || currencyCode();
  const n = wholePounds ? Math.round(Number(amount) || 0) : Number(amount) || 0;
  const parts = formatterFor(code).formatToParts(Math.abs(n));
  const symbol = parts.filter((p) => p.type === "currency").map((p) => p.value).join("");
  const whole = parts.filter((p) => p.type === "integer" || p.type === "group").map((p) => p.value).join("");
  const pence = wholePounds ? "" : parts.filter((p) => p.type === "decimal" || p.type === "fraction").map((p) => p.value).join("");
  const sign = n < 0 ? "−" : signed && n > 0 ? "+" : "";
  const splitPence = size === "xl" || size === "lg";
  const toneClass = tone === "auto" ? (n < 0 ? "zc-money--negative" : n > 0 ? "zc-money--positive" : null) : null;
  const spoken = `${wholePounds ? `about ${formatAmount(n, code, { signed }).replace(/\.00$/, "")}` : formatAmount(n, code, { signed })}${estimated ? ", estimate" : ""}`;

  const figure = (
    <span className={cx("zc-money", "zc-num", `zc-money--${size}`, toneClass, !estimated && className)} aria-label={spoken} role="text">
      <span aria-hidden="true">
        {sign}
        {splitPence ? <span className="zc-money__currency">{symbol}</span> : symbol}
        {whole}
        {pence && (splitPence ? <span className="zc-money__pence">{pence}</span> : pence)}
      </span>
    </span>
  );
  if (!estimated) return figure;
  return (
    <span className={cx("zc-money-wrap", className)}>
      {figure}
      <Badge tone="outline" aria-hidden="true">Estimate</Badge>
    </span>
  );
}

/** Small labelled figure for rows of 2–3 metrics (spec: max 3 at once). */
export function Metric({ label, value, hint, className }) {
  return (
    <div className={cx("zc-metric", className)}>
      <span className="zc-metric__value zc-num">{value}</span>
      <span className="zc-metric__label">{label}</span>
      {hint && <span className="zc-metric__label">{hint}</span>}
    </div>
  );
}
