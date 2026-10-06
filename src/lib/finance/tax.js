// Which earnings the tax estimate is based on.
// ZC 020 baseline: existing behaviour, which passes EVERY logged shift (all
// past tax years and all future shifts) to the annual estimator as if it
// were one year's income. Fixed in the follow-up commit.

import { estimateTax } from "../../utils/taxUtils";

/** Tax options stored on the profile. */
export function taxOptionsFromProfile(profile) {
  return {
    taxCode: profile?.settings?.taxCode,
    employment: profile?.settings?.employment,
    studentLoan: profile?.settings?.studentLoan,
    pensionPct: profile?.settings?.pensionPct,
  };
}

/**
 * The app's tax estimate, or null when the user has no profile yet or has
 * chosen to skip tax.
 */
export function taxEstimateForShifts(enriched, profile) {
  if (!profile || profile.tax_region === "skip") return null;
  const gross = enriched.reduce((n, s) => n + (s.earnings || 0), 0);
  return estimateTax(gross, profile.other_income || 0, profile.tax_region || "rest_of_uk", taxOptionsFromProfile(profile));
}
