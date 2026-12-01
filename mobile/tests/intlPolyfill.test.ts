// Hermes on iOS may lack Intl.DateTimeFormat#formatToParts; the polyfill must
// give the same parts the shared timesheet code reads.
import { numericParts } from "@/lib/intlPolyfill";

describe("Intl polyfill", () => {
  const opts = { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
  const fmt = new Intl.DateTimeFormat("en-GB", opts);
  const pick = (parts: { type: string; value: string }[]) =>
    Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));

  it.each(["2026-12-01T14:05:00Z", "2026-07-01T23:30:00Z", "2026-03-29T00:59:00Z"])("matches formatToParts for %s", (iso) => {
    const d = new Date(iso);
    const ours = numericParts(fmt.format(d), "en-GB", ["year", "month", "day", "hour", "minute"]);
    expect(pick(ours!)).toEqual(pick(fmt.formatToParts(d)));
  });

  it("gives up on text it can't read", () => {
    expect(numericParts("1 December 2026", "en-GB", ["year", "month", "day"])).toBeNull();
  });
});
