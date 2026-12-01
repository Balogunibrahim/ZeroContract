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

// Phase 5: shift maths, Home figures and the data services. The services
// take the Supabase client as a parameter, so they run on the app's client.
export { enrichShifts, summariseShifts, calcHours, realHourlyRate, shiftEarnings } from "@web/lib/finance/shifts";
export { recentEmployers, initialNewShift, formFromShift, applyEmployer, quickDates } from "@web/lib/shiftDefaults";
export { newId } from "@web/lib/ids";
export {
  londonClock,
  nextUpcomingShift,
  dayLabel,
  isOvernight,
  weekSummary,
  unpaidSummary,
  homeInsight,
  greetingFor,
} from "@web/lib/finance/home";
export { listShifts, createShift, updateShift, deleteShift, markShiftsPaid, setShiftPaid, isNetworkFailure, shiftToRow } from "@web/services/shiftService";
export { PERIODS, resolvePeriod, shiftsInPeriod, moneySummary, allPaydays, defaultPayday, weekRangeAt, monthRange } from "@web/lib/finance/money";
export { earningsBreakdown, takeHomeSplit } from "@web/lib/finance/breakdown";
export { taxEstimateForShifts } from "@web/lib/finance/tax";
export { taxYearFor, todayISO } from "@web/lib/finance/dates";
export { shiftStatus, workSections, weekView, totalsFor, FILTERS } from "@web/lib/finance/work";
export { shiftTimesheet, describeDifference, paidHours } from "@web/lib/finance/timesheet";
export { createShiftData } from "@web/features/shifts/shiftData";
export { getProfile, createProfile, profileFieldsFromUser, saveProfileUpdates } from "@web/services/profileService";

/** Web modules this bridge reads, relative to the repository's src/. */
export const SHARED_MODULES = [
  "lib/finance/paye.js",
  "lib/format.js",
  "lib/currency.js",
  "lib/shiftValidation.js",
  "lib/authErrors.js",
  "components/auth/signup.js",
  "services/authService.js",
  "lib/finance/shifts.js",
  "lib/finance/home.js",
  "services/shiftService.js",
  "features/shifts/shiftData.js",
  "lib/finance/work.js",
  "lib/finance/money.js",
  "lib/finance/breakdown.js",
  "lib/finance/tax.js",
  "lib/finance/dates.js",
  "lib/shiftDefaults.js",
  "lib/ids.js",
  "lib/finance/timesheet.js",
  "services/profileService.js",
] as const;
