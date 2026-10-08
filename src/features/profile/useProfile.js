// The signed in user's profile (ZC 010: moved from App.jsx; reads and writes
// go through the profile service, ZC 012).
//   loaded, error   first load settled, and whether it failed
//   retry()         load again after a failure
//   save(updates)   plain columns plus an optional settingsPatch of ONLY the
//                   changed keys; resolves to an error message or null
//   refresh()       re-read (used after Stripe Checkout)
// Plus the employers and workplaces kept in profile settings.
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { saveProfileUpdates, getProfile, createProfile, profileFieldsFromUser } from "../../services/profileService";
import { workplacesFrom, addWorkplace, removeWorkplace } from "../../lib/workplaces";
import { saveEmployerTaxSettings } from "../../lib/finance/employerTax";

// Stable empty list, so memoised values that depend on employers don't
// recompute on every render when there are none.
const NO_EMPLOYERS = [];

export function useProfile(user) {
  const [profile, setProfile] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  // Fetch the profile, creating it on first sign in. No React state changes
  // here; apply() puts the result on screen.
  const fetchProfile = async () => {
    const current = await getProfile(supabase, user.id);
    if (current.error) return { ok: false }; // don't create a duplicate profile on a failed read
    if (current.profile) return { ok: true, profile: current.profile };
    // First sign in: from the pending sign up form (email sign up) or the
    // sign in provider's details.
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem("zc_pending_profile") || "null"); } catch { pending = null; }
    const created = await createProfile(supabase, user.id, profileFieldsFromUser(user, pending));
    if (created.profile) sessionStorage.removeItem("zc_pending_profile");
    return { ok: true, profile: created.profile };
  };

  const apply = (r) => {
    setError(!r.ok);
    if (r.ok && r.profile) setProfile(r.profile);
    setLoaded(true);
  };

  // Load once on mount (fetch in the effect, set state when it resolves).
  const fetchOnMount = useEffectEvent(() => fetchProfile());
  const showOnMount = useEffectEvent((r) => apply(r));
  useEffect(() => {
    let active = true;
    fetchOnMount().then((r) => { if (active) showOnMount(r); });
    return () => { active = false; };
  }, []);

  const retry = async () => {
    setError(false);
    apply(await fetchProfile());
  };

  const refresh = async () => {
    const { profile: data } = await getProfile(supabase, user.id);
    if (data) setProfile(data);
    return data;
  };

  // The server merges a settings patch atomically, so a stale copy of
  // settings can't overwrite other keys (including the Stripe controlled
  // ones, which the database also blocks).
  const save = async (updates) => {
    let result;
    try {
      result = await saveProfileUpdates(supabase, user.id, updates);
    } catch (e) {
      return e.message;
    }
    if (result.error) return result.error;
    if (result.profile) {
      setProfile(result.profile);
      return null;
    }
    // No row existed yet: create one with the starting fields, then the updates.
    const created = await createProfile(supabase, user.id, profileFieldsFromUser(user), updates);
    if (created.profile) setProfile(created.profile);
    return created.error;
  };

  const employers = profile?.settings?.employers || NO_EMPLOYERS;
  // ZC 132: throws when the save fails, so callers can say so (it used to
  // report success either way).
  const addEmployer = async (emp) => {
    const next = [...employers, emp];
    const err = await save({ settingsPatch: { employers: next } });
    if (err) throw new Error(typeof err === "string" ? err : "Couldn't save that employer.");
    return next;
  };

  // Employer tax settings (ZC 160): dated versions on the employer in
  // profiles.settings.employers. Returns { errors } or { error } or {}.
  const saveEmployerTax = async (employer, input, effectiveFrom) => {
    const r = saveEmployerTaxSettings(employers, employer, input, effectiveFrom);
    if (Object.keys(r.errors).length) return { errors: r.errors };
    const err = await save({ settingsPatch: { employers: r.employers } });
    if (err) return { error: "Couldn't save your tax settings. Check your connection and try again." };
    return {};
  };

  // Saved workplaces (ZC 150): profiles.settings.workplaces.
  const workplaces = useMemo(() => workplacesFrom(profile?.settings), [profile]);
  const saveWorkplace = async (input) => {
    const res = addWorkplace(workplaces, input);
    if (res.error) return { error: res.error };
    const err = await save({ settingsPatch: { workplaces: res.list } });
    if (err) return { error: "Couldn't save that workplace. Check your connection and try again." };
    return { workplace: res.workplace };
  };
  const deleteWorkplace = (id) => save({ settingsPatch: { workplaces: removeWorkplace(workplaces, id) } });

  return { profile, loaded, error, retry, refresh, save, employers, addEmployer, saveEmployerTax, workplaces, saveWorkplace, deleteWorkplace };
}
