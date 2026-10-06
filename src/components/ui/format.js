import { currencyCode } from "../../lib/currency";

const formatters = new Map();

/** Cached en-GB currency formatter, always 2 decimal places. */
export function formatterFor(currency) {
  if (!formatters.has(currency)) {
    formatters.set(currency, new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }
  return formatters.get(currency);
}

/** "£1,234.50" / "−£12.40" (true minus sign). signed: "+£5.00" for positives. */
export function formatAmount(amount, currency = currencyCode(), { signed = false } = {}) {
  const n = Number(amount) || 0;
  const body = formatterFor(currency).format(Math.abs(n));
  if (n < 0) return `−${body}`;
  if (signed && n > 0) return `+${body}`;
  return body;
}
