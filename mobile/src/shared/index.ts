// Bridge to the web app's pure business logic (decision D1).
// Only modules with no DOM, browser storage or React imports are exported
// here; tests/shared.test.ts checks that this stays true. Add a module to
// this file before using it in a screen, never import ../src directly.
//
// Not exported on purpose: the sign out helpers in authService clear the
// web app's IndexedDB queue, so the app gets its own versions (Phase 4).

export { estimatePayPeriod, periodBounds, periodNumber, PAY_FREQUENCIES, STUDENT_LOAN_PLANS } from "@web/lib/finance/paye";
export { formatterFor, formatAmount, formatWholeAmount, formatHours, formatLongDate, formatShortDate, formatWeekday, formatDateRange, formatMonthYear } from "@web/lib/format";
export { setCurrency, currencyCode, currencySymbol } from "@web/lib/currency";
export { validateShift, normaliseForSave, firstInvalid, parseMoney, LONG_SHIFT_HOURS, HIGH_RATE } from "@web/lib/shiftValidation";
export { AUTH_MESSAGES, errorText, signupErrorMessage, loginErrorMessage, passwordUpdateMessage, isRecoverySessionMissing } from "@web/lib/authErrors";
export { validateSignup, MIN_PASSWORD, RESEND_COOLDOWN } from "@web/components/auth/signup";
export {
  signInWithEmail,
  signUpWithEmail,
  signupMetadata,
  resendSignupEmail,
  updatePassword,
  PRIVACY_POLICY_VERSION,
  TAX_REGIONS,
} from "@web/services/authService";

/** Web modules this bridge reads, relative to the repository's src/. */
export const SHARED_MODULES = [
  "lib/finance/paye.js",
  "lib/format.js",
  "lib/currency.js",
  "lib/shiftValidation.js",
  "lib/authErrors.js",
  "components/auth/signup.js",
  "services/authService.js",
] as const;
