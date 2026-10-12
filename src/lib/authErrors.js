// Plain messages for authentication errors (sign up and log in).
//
// Why this exists: supabase-js turns any 5xx reply from Supabase Auth into
// an AuthRetryableFetchError whose message is JSON.stringify(response),
// which is "{}". On 8 Oct 2026 the confirmation email couldn't be sent
// (SMTP 535 authentication failed), Auth replied 500, and the sign up form
// showed "{}". Screens now show a message from here, never the raw error.
//
// Never returns "{}", "[object Object]", "undefined", "null" or an empty
// string, and never passes on database or server internals.

export const AUTH_MESSAGES = {
  emailExists: "An account with that email already exists. Try logging in instead.",
  rateLimited: "Too many signup attempts. Please wait a few minutes and try again.",
  invalidEmail: "Please enter a valid email address.",
  weakPassword: "Your password must be at least 8 characters.",
  // Neutral: Supabase answers the same for a new email and one already registered.
  confirmEmail: "Check your email to finish signing up.",
  network: "Couldn't create your account. Check your connection and try again.",
  signupFailed: "Something went wrong creating your account. Please try again.",
  loginNetwork: "Couldn't log you in. Check your connection and try again.",
  loginFailed: "Something went wrong logging you in. Please try again.",
  // S2: one message whether or not the email has an account (no enumeration).
  loginInvalid: "Email or password is incorrect. Try again, or use Forgot password to reset it.",
  // S1: used once leaked password protection is on (Supabase rejects breached passwords).
  pwnedPassword: "This password has appeared in a data breach. Please choose a different one.",
  passwordUpdateFailed: "Couldn't update your password. Please try again, or request a new reset link.",
  // Reset screen: no recovery session (link expired, already used, or opened elsewhere).
  resetLinkExpired: "This reset link has expired or has already been used. Go back to log in and use Forgot password to get a new one.",
  // Reset screen: Supabase didn't answer in time, so the outcome is unknown.
  passwordUpdateTimeout: "We couldn't confirm your new password. Check your connection and try again, or log in with your new password.",
};

const USELESS = /^\s*(\{\s*\}|\[\s*\]|\[object \w+\]|undefined|null|nan|error|true|false)?\s*$/i;
// Text that would show internals to the user (database, SQL, server code).
const INTERNAL = /database|sql|relation |column |constraint|trigger|function |syntax|unexpected_failure|stack|smtp|\b5\d\d\b|internal|exception|null value|violates|duplicate key|pgrst|jwt/i;

const str = (v) => (typeof v === "string" ? v : "");

/** The most useful human readable text inside an error-like value, or "". */
export function errorText(err, depth = 0) {
  if (err === null || err === undefined || depth > 3) return "";
  if (typeof err === "string") return USELESS.test(err) ? "" : err.trim();
  if (typeof err !== "object") return "";
  for (const key of ["message", "error_description", "msg"]) {
    const t = str(err[key]).trim();
    if (t && !USELESS.test(t)) return t;
  }
  if (typeof err.error === "string" && !USELESS.test(err.error)) return err.error.trim();
  if (err.error && typeof err.error === "object") return errorText(err.error, depth + 1);
  if (err.cause && typeof err.cause === "object") return errorText(err.cause, depth + 1);
  return "";
}

const codeOf = (err) => (err && typeof err === "object" ? String(err.code || err.error_code || err?.error?.code || "").toLowerCase() : "");
const statusOf = (err) => (err && typeof err === "object" ? Number(err.status ?? err.statusCode ?? err?.error?.status) : NaN);

function isNetwork(err, text) {
  if (err && typeof err === "object" && err.name === "AuthRetryableFetchError" && statusOf(err) === 0) return true;
  if (typeof TypeError !== "undefined" && err instanceof TypeError && /fetch|network|load failed/i.test(text)) return true;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|offline/i.test(text);
}

/** Supabase rejected the password because it is in a known breach (leaked password protection). */
function isPwned(err, lower) {
  const reasons = err && typeof err === "object" ? err.reasons || err?.error?.reasons || err?.weak_password?.reasons : null;
  return (Array.isArray(reasons) && reasons.includes("pwned")) || /pwned|data breach|been leaked|known to be weak/.test(lower);
}

/**
 * A message for a failed sign up. `err` can be anything: a Supabase
 * AuthError, an Error, a string, a plain object or nothing at all.
 */
export function signupErrorMessage(err) {
  const text = errorText(err);
  const lower = text.toLowerCase();
  const code = codeOf(err);
  const status = statusOf(err);

  if (isNetwork(err, lower)) return AUTH_MESSAGES.network;
  if (code === "user_already_exists" || code === "email_exists" || /already registered|already exists|already been registered/.test(lower)) return AUTH_MESSAGES.emailExists;
  if (status === 429 || /rate_limit|too_many/.test(code) || /rate limit|too many|security purposes/.test(lower)) return AUTH_MESSAGES.rateLimited;
  if (code === "email_address_invalid" || /invalid.*email|email.*invalid|unable to validate email|valid email/.test(lower)) return AUTH_MESSAGES.invalidEmail;
  if (isPwned(err, lower)) return AUTH_MESSAGES.pwnedPassword;
  if (code === "weak_password" || (err && typeof err === "object" && err.name === "AuthWeakPasswordError") || /password should be|password is too|weak password|at least \d+ characters/.test(lower)) return AUTH_MESSAGES.weakPassword;
  // Server failures (5xx) carry no useful text; anything that looks internal stays hidden.
  if (status >= 500 || !text || INTERNAL.test(text)) return AUTH_MESSAGES.signupFailed;
  return text;
}

/** A message for a failed log in when it isn't one of the cases the form already handles. */
export function loginErrorMessage(err) {
  const text = errorText(err);
  if (isNetwork(err, text.toLowerCase())) return AUTH_MESSAGES.loginNetwork;
  if (statusOf(err) >= 500 || !text || INTERNAL.test(text)) return AUTH_MESSAGES.loginFailed;
  return text;
}

/** A message for a failed password update (reset password screen). */
export function passwordUpdateMessage(err) {
  const text = errorText(err);
  const lower = text.toLowerCase();
  if (isNetwork(err, lower)) return AUTH_MESSAGES.loginNetwork.replace("log you in", "update your password");
  if (isPwned(err, lower)) return AUTH_MESSAGES.pwnedPassword;
  const code = codeOf(err);
  // Before the weak check: Supabase's "New password should be different from
  // the old password." also matches /password should be/.
  if (code === "same_password" || /different from the old password|same as the old/.test(lower)) return "Choose a password you haven't used for this account before.";
  if (code === "weak_password" || (err && typeof err === "object" && err.name === "AuthWeakPasswordError") || /password should be|password is too|weak password|at least \d+ characters/.test(lower)) return AUTH_MESSAGES.weakPassword;
  if (statusOf(err) >= 500 || !text || INTERNAL.test(text)) return AUTH_MESSAGES.passwordUpdateFailed;
  return text;
}

/** True when a password update failed because there is no recovery session. */
export function isRecoverySessionMissing(err) {
  if (!err || typeof err !== "object") return false;
  const code = codeOf(err);
  return err.name === "AuthSessionMissingError" || code === "session_not_found" || code === "session_expired" || /auth session missing/i.test(String(err.message || ""));
}
