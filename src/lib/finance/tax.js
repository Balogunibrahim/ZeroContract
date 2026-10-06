// Which earnings the tax estimate is based on.
//
// Changed (audit fix 1): the estimate used to add up EVERY logged shift,
// across all past tax years and all future shifts, and treat the total as
// one year's income. It now covers only the UK tax year containing today
// (6 April to 5 April): shifts already worked plus shifts already scheduled
// in that tax year, with that year's rates.

import { estimateTax } from "../../utils/taxUtils";
import { taxYearFor } from "./dates";

/** Tax options stored on the profile. */
export function taxOptionsFromProfile(profile) {
  return {
    taxCode: profile?.settings?.taxCode,
    employment: profile?.settings?.employment,
    studentLoan: profile?.settings?.studentLoan,
    pensionPct: profile?.settings?.pensionPct,
  };
}

/** Shifts dated inside a tax year (inclusive). */
export function shiftsInTaxYear(enriched, taxYear) {
  return enriched.filter((s) => s.date >= taxYear.start && s.date <= taxYear.end);
}

/** Gross shift earnings for the tax year containing `today`, to the penny. */
export function taxYearGross(enriched, today) {
  const year = taxYearFor(today);
  const total = shiftsInTaxYear(enriched, year).reduce((n, s) => n + (s.earnings || 0), 0);
  return Math.round(total * 100) / 100;
}

/**
 * The app's tax estimate for the current tax year, or null when the user
 * has no profile yet or has chosen to skip tax.
 * The result includes `taxYear` ({ key, start, end }) and `shiftCount`.
 */
export function taxEstimateForShifts(enriched, profile, today) {
  if (!profile || profile.tax_region === "skip") return null;
  const taxYear = taxYearFor(today);
  const counted = shiftsInTaxYear(enriched, taxYear);
  const gross = Math.round(counted.reduce((n, s) => n + (s.earnings || 0), 0) * 100) / 100;
  const estimate = estimateTax(gross, profile.other_income || 0, profile.tax_region || "rest_of_uk", {
    ...taxOptionsFromProfile(profile),
    taxYear: taxYear.key,
  });
  return { ...estimate, taxYear, shiftCount: counted.length };
}
