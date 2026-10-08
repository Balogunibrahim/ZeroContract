// Everything the screens show about money, derived from the shifts and
// profile (ZC 010: moved from App.jsx). Every figure comes from the finance
// engine in src/lib/finance; nothing is calculated here.
import { useMemo } from "react";
import { enrichShifts, summariseShifts } from "../../lib/finance/shifts";
import { todayISO } from "../../lib/finance/dates";
import { taxEstimateForShifts, taxYearGross } from "../../lib/finance/tax";
import { taxYearFor } from "../../lib/finance/dates";
import { estimateByEmployer } from "../../lib/finance/employerTax";

export function useLedger({ shifts, profile, employers }) {
  const today = todayISO();
  const enriched = useMemo(() => enrichShifts(shifts), [shifts]);
  const summary = summariseShifts(enriched, today);
  const taxEstimate = taxEstimateForShifts(enriched, profile, today); // current UK tax year only
  // ZC 160: per employer, per pay period estimates for this tax year, each
  // employer with its own dated tax settings. Employers without settings
  // are listed with gross only; the annual estimate above is unchanged.
  const employerTax = useMemo(() => {
    const ty = taxYearFor(today);
    return estimateByEmployer({ shifts: enriched, employers, from: ty.start, to: ty.end });
  }, [enriched, employers, today]);
  const shiftsWithTravel = enriched.filter((s) => s.travelCost > 0).sort((a, b) => (a.date < b.date ? 1 : -1));

  // Employers for the picker: saved list + any employer ever used on a shift
  // (most recent rate wins for shift-derived ones), deduped by name.
  const employerOptions = useMemo(() => {
    const byName = new Map();
    employers.forEach((e) => byName.set(e.name.toLowerCase(), { ...e }));
    [...enriched]
      .filter((s) => s.employer)
      .sort((a, b) => (a.date < b.date ? 1 : -1)) // most recent first
      .forEach((s) => {
        const key = s.employer.toLowerCase();
        if (!byName.has(key)) byName.set(key, { name: s.employer, rate: s.rate });
      });
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [employers, enriched]);

  return {
    today,
    enriched,
    ...summary,
    taxEstimate,
    employerTax,
    taxYearGross: taxYearGross(enriched, today),
    shiftsWithTravel,
    employerOptions,
    lastWorkAddress: [...enriched].reverse().find((s) => s.workAddress)?.workAddress || "",
  };
}
