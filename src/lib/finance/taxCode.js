// PAYE tax codes for the employer tax estimator (ZC 160).
//
// Users type the code from their payslip. We tidy it (trim, upper case,
// remove spaces, so "s1257l w1" becomes "S1257LW1") but never change its
// meaning, and we reject text that isn't a tax code instead of guessing.
//
// Supported shapes (with an optional S Scotland or C Wales prefix):
//   1257L, 1100M, 1383N, 500T  allowance codes (number x 10 is the allowance)
//   0T                         no allowance, normal bands
//   K475                       negative allowance (adds to taxable pay)
//   BR                         everything at the basic rate
//   D0, D1 (S: D0 to D3)       everything at one higher rate
//   NT                         no tax (SNT, CNT also used)
// and an optional emergency marker W1, M1 or X (non cumulative basis).

import { regionForPrefix } from "./taxRegions.js";

// Shape follows HMRC's RTI tax code pattern: no leading zeros (except 0T),
// K numbers from 1, up to six digits.
const CODE_RE = /^(S|C)?(NT|BR|D(\d)|0T|K([1-9]\d{0,5})|([1-9]\d{0,5})([LMNT]))(W1|M1|X)?$/;

/** "  s1257l w1 " → "S1257LW1". Only whitespace and case change. */
export function normaliseTaxCode(input) {
  return String(input ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Parse a tax code.
 * @returns {{ valid: true, code, prefix, region, kind, allowanceNumber?, dBand?, emergency } |
 *           { valid: false, code, error }}
 *   kind: "allowance" | "k" | "BR" | "D" | "NT"
 *   region: "SCOTLAND" | "WALES" | null (no prefix: England/NI rates)
 *   emergency: true for W1, M1 or X (each period worked out on its own)
 */
export function parseTaxCode(input) {
  const code = normaliseTaxCode(input);
  if (!code) return { valid: false, code, error: "empty" };
  const m = code.match(CODE_RE);
  if (!m) return { valid: false, code, error: "malformed" };
  const [, prefix = "", body, dDigit, kNum, num] = m;
  const emergency = !!m[7];
  const base = { valid: true, code, prefix, region: regionForPrefix(prefix), emergency };

  if (body === "NT") return { ...base, kind: "NT" };
  if (body === "BR") return { ...base, kind: "BR" };
  if (dDigit !== undefined) {
    const d = Number(dDigit);
    const max = prefix === "S" ? 3 : 1; // Scotland D0 to D3, elsewhere D0, D1
    if (d > max) return { valid: false, code, error: "unknown_d_code" };
    return { ...base, kind: "D", dBand: `D${d}` };
  }
  if (kNum !== undefined) return { ...base, kind: "k", allowanceNumber: Number(kNum) };
  if (body === "0T") return { ...base, kind: "allowance", allowanceNumber: 0 };
  return { ...base, kind: "allowance", allowanceNumber: Number(num) };
}

export const TAX_CODE_HINT = "Enter the tax code shown on your payslip.";
export const TAX_CODE_INVALID = "Enter a valid UK tax code, like S1257L.";

/** A plain message for a rejected code, for the UI (null when valid or empty). */
export function taxCodeError(input) {
  const p = parseTaxCode(input);
  if (p.valid || p.error === "empty") return null; // empty: the form decides if it's required
  return TAX_CODE_INVALID;
}

/**
 * A warning when a valid code's prefix disagrees with the chosen region.
 * Never changes either value; the user decides. null when they agree.
 * region: "SCOTLAND" | "ENGLAND" | "WALES" | "NORTHERN_IRELAND"
 */
export function taxCodeRegionWarning(input, region) {
  const p = parseTaxCode(input);
  if (!p.valid || p.kind === "NT" || !region) return null;
  if (p.region === "SCOTLAND" && region !== "SCOTLAND") return "This tax code is marked as Scottish. Check your tax region.";
  if (p.region === "WALES" && region !== "WALES") return "This tax code is marked as Welsh. Check your tax region.";
  if (!p.region && region === "SCOTLAND") return "Scottish tax codes start with S. Check your tax code or tax region.";
  if (!p.region && region === "WALES") return "Welsh tax codes start with C. Check your tax code or tax region.";
  return null;
}

/** The standard code for a region when the user hasn't entered one, e.g. S1257L. */
export function standardTaxCode(regionId, personalAllowance) {
  const prefix = regionId === "SCOTLAND" ? "S" : regionId === "WALES" ? "C" : "";
  return `${prefix}${Math.floor(personalAllowance / 10)}L`;
}
