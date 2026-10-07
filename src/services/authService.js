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

/** Create an account with email and password. */
export function signUpWithEmail(supabase, email, password) {
  return supabase.auth.signUp({ email, password });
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
