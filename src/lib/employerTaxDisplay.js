// Display helpers for employer tax settings (ZC 160).
import { REGIONS } from "./finance/taxRegions";
import { PAY_FREQUENCIES } from "./finance/paye";

/** "8 Oct 2026" */
export function formatTaxDate(iso) {
  if (!iso) return "the start";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** One line for a version: "S1257L · Scotland · Weekly". */
export function taxSettingsLine(v) {
  if (!v) return "";
  return [v.taxCode || "No tax code", REGIONS[v.region]?.label, PAY_FREQUENCIES[v.payFrequency]?.label].filter(Boolean).join(" · ");
}
