// Sign out actions (ZC 112). Calling Supabase signOut with no options signs
// out EVERY session for the user (Supabase's default scope is "global"), so
// each action passes its scope explicitly.

/**
 * Sign out of this device only. Other devices stay signed in.
 * Returns an error message, or null.
 */
export async function signOutThisDevice(supabase) {
  const { error } = (await supabase.auth.signOut({ scope: "local" })) || {};
  return error ? error.message || "Couldn't sign out. Try again." : null;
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
  return error ? "Couldn't sign out of your other devices. Check your connection and try again." : null;
}
