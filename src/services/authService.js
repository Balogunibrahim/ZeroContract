// Authentication actions (ZC 013). Every call to Supabase Auth goes through
// here; the current session comes from useAuth() (src/features/auth).
//
// Sign in, sign up, password reset and password update return Supabase's
// own result ({ data, error }) unchanged, so the screens keep their existing
// error messages.
//
// Sign out (ZC 112): calling Supabase signOut with no options signs out
// EVERY session for the user (its default scope is "global"), so each
// action passes its scope explicitly.
//
// ZC 121: a successful sign out also clears shifts waiting to upload on this
// device (the auth store does the same on any SIGNED_OUT event).
import { clearPendingShifts } from "../lib/offline/pendingShifts";

/** Email and password sign in. */
export function signInWithEmail(supabase, email, password) {
  return supabase.auth.signInWithPassword({ email, password });
}

/** The privacy policy version a new account agrees to (its "Last updated" month). */
export const PRIVACY_POLICY_VERSION = "2026-10";
export const TAX_REGIONS = ["rest_of_uk", "scotland", "skip"];

/**
 * What travels with the sign up request (Supabase user_metadata), so the
 * profile can be created with the right first name and tax region even if
 * the confirmation link opens in another tab. The consent flag records that
 * this sign up request was sent with the privacy box ticked; it is supporting
 * evidence only (user editable), not the authoritative consent record.
 */
export function signupMetadata({ firstName, taxRegion } = {}) {
  return {
    first_name: String(firstName || "").trim().slice(0, 100),
    tax_region: TAX_REGIONS.includes(taxRegion) ? taxRegion : "rest_of_uk",
    privacy_consent: true,
    privacy_policy_version: PRIVACY_POLICY_VERSION,
  };
}

/** Create an account with email and password. `details` is the sign up form. */
export function signUpWithEmail(supabase, email, password, details) {
  return supabase.auth.signUp(details ? { email, password, options: { data: signupMetadata(details) } } : { email, password });
}

/**
 * Send the sign up confirmation email again. Supabase rate limits this and
 * answers the same way whether or not the email has an account waiting.
 */
export function resendSignupEmail(supabase, email) {
  return supabase.auth.resend({ type: "signup", email });
}

/** Google, Apple or Facebook sign in; comes back to this site. */
export function signInWithProvider(supabase, provider, redirectTo) {
  return supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
}

/** Email a password reset link that opens /reset-password. */
export function sendPasswordReset(supabase, email, redirectTo) {
  return supabase.auth.resetPasswordForEmail(email, { redirectTo });
}

/** Set a new password (from the reset link's session). */
export function updatePassword(supabase, password) {
  return supabase.auth.updateUser({ password });
}

/**
 * Sign out of this device only. Other devices stay signed in.
 * Returns an error message, or null.
 */
export async function signOutThisDevice(supabase) {
  const { error } = (await supabase.auth.signOut({ scope: "local" })) || {};
  if (error) return error.message || "Couldn't sign out. Try again.";
  await clearPendingShifts();
  return null;
}

/**
 * Sign out of every device, including this one. Supabase revokes all of the
 * user's sessions on the server; other devices lose access when their
 * current sign in token expires (they can no longer renew it).
 * Needs a connection: returns an error message if the server call fails, in
 * which case nothing has been signed out.
 */
export async function signOutEverywhere(supabase) {
  const { error } = (await supabase.auth.signOut({ scope: "global" })) || {};
  if (error) return "Couldn't sign out of your other devices. Check your connection and try again.";
  await clearPendingShifts();
  return null;
}

// ---- Account deletion (ZC 113) --------------------------------------------
// The browser only asks. The delete-account Edge Function verifies the
// session and deletes the account the token belongs to, using server only
// credentials. No user id is sent.

export const DELETE_ACCOUNT_MESSAGES = {
  failed: "We couldn't delete your account. Nothing has been removed. Please try again.",
  network: "Couldn't reach Zero Contract. Check your connection and try again.",
};

/** Session and user specific data this device keeps outside React state. */
const SESSION_KEYS = ["zc_pending_profile", "zc_weather"];

/**
 * Remove everything about the signed in user from this device: the Supabase
 * session, shifts waiting to upload, pending sign up details, cached weather
 * and this browser's push subscription. Best effort: never throws.
 */
export async function clearLocalUserData(supabase, { storage = globalThis.localStorage, session = globalThis.sessionStorage, nav = globalThis.navigator } = {}) {
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The server session is already gone; the stored copy is removed below.
  }
  try {
    for (const k of Object.keys(storage || {})) if (/^sb-.*-auth-token/.test(k)) storage.removeItem(k);
  } catch { /* storage unavailable */ }
  try {
    for (const k of SESSION_KEYS) session?.removeItem(k);
  } catch { /* storage unavailable */ }
  try {
    await clearPendingShifts();
  } catch { /* nothing pending */ }
  try {
    if (nav?.serviceWorker && "PushManager" in globalThis) {
      const reg = await nav.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      await sub?.unsubscribe();
    }
  } catch { /* push not set up */ }
}

/**
 * Permanently delete the signed in user's account, then sign this device out
 * and clear local data. Returns null on success or a message to show.
 */
export async function deleteMyAccount(supabase) {
  let result;
  try {
    result = await supabase.functions.invoke("delete-account", { body: { confirm: true } });
  } catch {
    return DELETE_ACCOUNT_MESSAGES.network;
  }
  const { data, error } = result || {};
  if (error || !data?.deleted) {
    let message = "";
    try {
      const body = await error?.context?.json?.();
      if (typeof body?.message === "string" && body.message.length < 200) message = body.message;
    } catch { /* not JSON */ }
    if (!message && (error?.name === "FunctionsFetchError" || error?.name === "FunctionsRelayError")) return DELETE_ACCOUNT_MESSAGES.network;
    return message || DELETE_ACCOUNT_MESSAGES.failed;
  }
  await clearLocalUserData(supabase);
  return null;
}
