// Hermes on iOS implements Intl through the system formatters and leaves out
// some methods. The shared web code calls Intl.DateTimeFormat#formatToParts
// to find London's UTC offset (lib/finance/timesheet.js), which runs when a
// shift is saved. If the method is missing, this builds the parts from
// format() for the all numeric options that code uses. It changes nothing
// where the method exists (Android, tests, the web).

type Part = { type: string; value: string };

const NUMERIC_ORDER: Record<string, string[]> = {
  // en-GB: "01/12/2026, 14:05"
  "en-GB": ["day", "month", "year", "hour", "minute", "second"],
  // en-CA: "2026-12-01, 14:05"
  "en-CA": ["year", "month", "day", "hour", "minute", "second"],
};

/** Parts for an all numeric date and time, or null when the output isn't one. */
export function numericParts(text: string, locale: string, fields: string[]): Part[] | null {
  const order = (NUMERIC_ORDER[locale] ?? NUMERIC_ORDER["en-GB"]!).filter((f) => fields.includes(f));
  const tokens = text.match(/\d+|\D+/g) ?? [];
  const digits = tokens.filter((t) => /^\d+$/.test(t));
  if (digits.length !== order.length) return null;
  let i = 0;
  return tokens.map((t) => (/^\d+$/.test(t) ? { type: order[i++]!, value: t } : { type: "literal", value: t }));
}

export function installIntlPolyfill(): void {
  const proto = Intl.DateTimeFormat.prototype as Intl.DateTimeFormat & { formatToParts?: unknown };
  if (typeof proto.formatToParts === "function") return;
  Object.defineProperty(proto, "formatToParts", {
    configurable: true,
    writable: true,
    value: function formatToParts(this: Intl.DateTimeFormat, date?: Date | number): Part[] {
      const text = this.format(date);
      const opts = this.resolvedOptions();
      const fields = ["year", "month", "day", "hour", "minute", "second"].filter((f) => (opts as unknown as Record<string, unknown>)[f] !== undefined);
      return numericParts(text, opts.locale, fields) ?? [{ type: "literal", value: text }];
    },
  });
}

installIntlPolyfill();
