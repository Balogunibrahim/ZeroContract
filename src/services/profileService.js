// Profile reads and writes (ZC 012). The only place the app talks to the
// `profiles` table. Row level security limits every query to the signed in
// user's own row (ZC 110).
//
// Sensitive fields are handled deliberately:
//   1. Settings are never sent as a whole object: only the keys the user
//      changed go to the server, which merges them atomically
//      (public.update_my_settings). Stripe controlled keys are dropped here
//      as well as being blocked by the database trigger (ZC 101).
//   2. Only EDITABLE_COLUMNS can be changed from the app. The id, privacy
//      consent, created_at and server managed fields (owed_reminder_sent_on)
//      are dropped from any update.
//   3. Privacy consent is recorded once, when the profile is created.

const NETWORK = "Check your connection and try again.";
const SAVE_ERROR = `Couldn't save your changes. ${NETWORK}`;
export const PROTECTED_SETTINGS_KEYS = ["zeroPlus", "zeroPlusStatus", "stripeCustomerId", "stripeSubscriptionId"];

/** Profile columns the user can change from the app. */
export const EDITABLE_COLUMNS = ["first_name", "last_name", "profession", "tax_region", "other_income", "home_address"];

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
  const { settingsPatch, ...rest } = updates;
  const columns = {};
  for (const k of EDITABLE_COLUMNS) if (Object.prototype.hasOwnProperty.call(rest, k)) columns[k] = rest[k];
  return { columns, settingsPatch: sanitizeSettingsPatch(settingsPatch) };
}

/**
 * Save profile changes for the signed-in user.
 * @returns {{ profile: object|null, error: string|null }}
 */
export async function saveProfileUpdates(supabase, userId, updates) {
  // A full settings object is a programming error and still throws.
  const { columns, settingsPatch } = splitProfileUpdates(updates);
  let profile = null;
  try {
    if (Object.keys(columns).length > 0) {
      const { data, error } = await supabase.from("profiles").update(columns).eq("id", userId).select().maybeSingle();
      if (error) return { profile: null, error: SAVE_ERROR, cause: error.message || null };
      profile = data;
    }

    if (Object.keys(settingsPatch).length > 0) {
      const { data, error } = await supabase.rpc("update_my_settings", { p_patch: settingsPatch });
      if (error) return { profile: null, error: SAVE_ERROR, cause: error.message || null };
      const row = Array.isArray(data) ? data[0] : data;
      // A missing profile comes back as null or an all-null row.
      profile = row && row.id ? row : null;
    }
  } catch (e) {
    return { profile: null, error: SAVE_ERROR, cause: e?.message || null };
  }
  return { profile, error: null, cause: null };
}

/**
 * Build the insert row for a profile that doesn't exist yet: editable
 * columns only, plus the privacy consent record (given at sign up).
 */
export function newProfileRow(userId, base, updates = {}, now = new Date()) {
  const { columns: baseColumns } = splitProfileUpdates(base || {});
  const { columns, settingsPatch } = splitProfileUpdates(updates);
  const row = { ...baseColumns, ...columns, id: userId, privacy_consent: true, privacy_consent_at: now.toISOString() };
  // D6 (once applied): the database ignores these two and copies the server
  // recorded consent instead (public.protect_privacy_consent). Still sent so
  // the app keeps working the same way before the migration is applied.
  if (Object.keys(settingsPatch).length > 0) row.settings = settingsPatch;
  return row;
}

/**
 * Starting fields for a new profile: the sign up form if the user filled it
 * in (email sign up), otherwise the name from their sign in provider
 * (Google, Apple, Facebook) or their email address.
 */
export function profileFieldsFromUser(user, pending = null) {
  if (pending && typeof pending === "object") {
    return {
      first_name: String(pending.first_name || "").trim(),
      last_name: String(pending.last_name || "").trim(),
      profession: String(pending.profession || "").trim(),
      tax_region: pending.tax_region || "rest_of_uk",
    };
  }
  const meta = user?.user_metadata || {};
  // Email sign up: the form's details travel with the sign up request, so
  // they survive the confirmation link opening in another tab or browser.
  const signupFirst = typeof meta.first_name === "string" ? meta.first_name.trim().slice(0, 100) : "";
  if (signupFirst) {
    const region = ["rest_of_uk", "scotland", "skip"].includes(meta.tax_region) ? meta.tax_region : "rest_of_uk";
    return { first_name: signupFirst, last_name: "", profession: "", tax_region: region };
  }
  const fullName = String(meta.full_name || meta.name || "").trim();
  const parts = fullName ? fullName.split(/\s+/) : [];
  const first = parts.shift() || (user?.email ? user.email.split("@")[0] : "there");
  return { first_name: first, last_name: parts.join(" "), profession: "", tax_region: "rest_of_uk" };
}

/** The signed in user's profile, or null if it doesn't exist yet. { profile, error, cause } */
export async function getProfile(supabase, userId) {
  try {
    const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error) return { profile: null, error: `Couldn't load your profile. ${NETWORK}`, cause: error.message || null };
    return { profile: data || null, error: null, cause: null };
  } catch (e) {
    return { profile: null, error: `Couldn't load your profile. ${NETWORK}`, cause: e?.message || null };
  }
}

/** Create the profile (first sign in or sign up). { profile, error, cause } */
export async function createProfile(supabase, userId, fields, updates = {}) {
  try {
    const row = newProfileRow(userId, fields, updates); // validated before anything is sent
    const { data, error } = await supabase.from("profiles").insert(row).select().single();
    if (error) return { profile: null, error: `Couldn't set up your profile. ${NETWORK}`, cause: error.message || null };
    return { profile: data || null, error: null, cause: null };
  } catch (e) {
    return { profile: null, error: `Couldn't set up your profile. ${NETWORK}`, cause: e?.message || null };
  }
}
