// Profile writes. Settings are never sent as a whole object: only the keys the
// user changed go to the server, which merges them atomically
// (public.update_my_settings). Stripe controlled keys are dropped here as well
// as being blocked by the database trigger.

export const PROTECTED_SETTINGS_KEYS = ["zeroPlus", "zeroPlusStatus", "stripeCustomerId", "stripeSubscriptionId"];

/** Remove server owned keys from a settings patch. */
export function sanitizeSettingsPatch(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return {};
  const clean = { ...patch };
  for (const k of PROTECTED_SETTINGS_KEYS) delete clean[k];
  return clean;
}

/**
 * Split an update into plain profile columns and a settings patch.
 * `updates.settingsPatch` holds only changed settings keys. A full `settings`
 * object is rejected so a stale copy can never be written back.
 */
export function splitProfileUpdates(updates = {}) {
  if (Object.prototype.hasOwnProperty.call(updates, "settings")) {
    throw new Error("Pass settingsPatch (changed keys only), not a full settings object.");
  }
  const { settingsPatch, ...columns } = updates;
  delete columns.id;
  return { columns, settingsPatch: sanitizeSettingsPatch(settingsPatch) };
}

/**
 * Save profile changes for the signed-in user.
 * @returns {{ profile: object|null, error: string|null }}
 */
export async function saveProfileUpdates(supabase, userId, updates) {
  const { columns, settingsPatch } = splitProfileUpdates(updates);
  let profile = null;

  if (Object.keys(columns).length > 0) {
    const { data, error } = await supabase.from("profiles").update(columns).eq("id", userId).select().maybeSingle();
    if (error) return { profile: null, error: error.message };
    profile = data;
  }

  if (Object.keys(settingsPatch).length > 0) {
    const { data, error } = await supabase.rpc("update_my_settings", { p_patch: settingsPatch });
    if (error) return { profile: null, error: error.message };
    const row = Array.isArray(data) ? data[0] : data;
    // A missing profile comes back as null or an all-null row.
    profile = row && row.id ? row : null;
  }

  return { profile, error: null };
}

/** Build the insert row for a profile that doesn't exist yet. */
export function newProfileRow(userId, base, updates = {}) {
  const { columns, settingsPatch } = splitProfileUpdates(updates);
  const row = { ...base, ...columns, id: userId };
  if (Object.keys(settingsPatch).length > 0) row.settings = settingsPatch;
  return row;
}
