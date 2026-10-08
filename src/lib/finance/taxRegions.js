// Tax regions for the employer tax estimator (ZC 160).
//
// One place that says, for each UK region, which income tax bands apply and
// which tax code prefix HMRC uses. The calculation (paye.js) never names a
// region itself: it asks this file. Adding or changing a region (for example
// separate Welsh rates, if they ever differ) means editing REGIONS and the
// rate table in lib/tax.js, not the engine.
//
// Scotland is the primary supported region for the current rollout.

import { TAX_YEARS, DEFAULT_TAX_YEAR } from "../tax.js";
import { taxYearFor } from "./dates.js";

export const REGION_IDS = ["SCOTLAND", "ENGLAND", "WALES", "NORTHERN_IRELAND"];

/**
 * bands:  key into TAX_YEARS[year].regions
 * prefix: tax code prefix HMRC gives employees of this region ("" = none)
 * dCodes: rate band each D code uses (by band name in the rate table)
 * basic:  band name a BR code uses
 */
export const REGIONS = {
  SCOTLAND: { id: "SCOTLAND", label: "Scotland", bands: "scotland", prefix: "S", basic: "Basic", dCodes: { D0: "Intermediate", D1: "Higher", D2: "Advanced", D3: "Top" } },
  ENGLAND: { id: "ENGLAND", label: "England", bands: "rest_of_uk", prefix: "", basic: "Basic", dCodes: { D0: "Higher", D1: "Additional" } },
  WALES: { id: "WALES", label: "Wales", bands: "rest_of_uk", prefix: "C", basic: "Basic", dCodes: { D0: "Higher", D1: "Additional" } },
  NORTHERN_IRELAND: { id: "NORTHERN_IRELAND", label: "Northern Ireland", bands: "rest_of_uk", prefix: "", basic: "Basic", dCodes: { D0: "Higher", D1: "Additional" } },
};

/** The region a tax code prefix points to: "S" Scotland, "C" Wales, none England/NI rates. */
export function regionForPrefix(prefix) {
  if (prefix === "S") return "SCOTLAND";
  if (prefix === "C") return "WALES";
  return null;
}

/** Normalise a stored or typed region to one of REGION_IDS, or null. */
export function normaliseRegionId(value) {
  const v = String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (REGION_IDS.includes(v)) return v;
  if (v === "SCOTTISH") return "SCOTLAND";
  if (v === "WELSH") return "WALES";
  if (v === "NI") return "NORTHERN_IRELAND";
  return null;
}

/**
 * The rate table for a date's tax year. Falls back to the latest known year
 * (and says so) when the year isn't in TAX_YEARS yet.
 */
export function ratesForDate(isoDate) {
  const ty = taxYearFor(isoDate);
  const known = Object.prototype.hasOwnProperty.call(TAX_YEARS, ty.key);
  const key = known ? ty.key : DEFAULT_TAX_YEAR;
  return { taxYear: ty, ratesYear: key, ratesKnown: known, rates: TAX_YEARS[key] };
}

/**
 * Income tax bands for a region as widths above the personal allowance
 * (how PAYE applies them), e.g. Scotland 2026/27 starter 3,967 at 19%.
 * The last band has width Infinity.
 */
export function bandWidths(rates, regionId) {
  const region = REGIONS[regionId] || REGIONS.ENGLAND;
  const bands = rates.regions[region.bands].bands;
  let prev = rates.personalAllowance;
  return bands.map((b) => {
    const width = Number.isFinite(b.to) ? b.to - prev : Infinity;
    prev = b.to;
    return { name: b.name, rate: b.rate, width };
  });
}

/** Rate of a named band in a region ("Basic", "Intermediate"...), or null. */
export function bandRate(rates, regionId, name) {
  const b = bandWidths(rates, regionId).find((x) => x.name === name);
  return b ? b.rate : null;
}
