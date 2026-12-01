// The signed in user's shifts and profile, shared by every tab (Phase 5).
// Reads and writes go through the web app's services and shift store (D1),
// so the queries, RLS behaviour and maths are the same as on the web.
//
// Not yet ported (Phase 6): the offline queue for shifts created without a
// connection. Until then a failed save simply reports the error.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createProfile, createShiftData, enrichShifts, getProfile, profileFieldsFromUser, saveProfileUpdates, setCurrency } from "@/shared";

export type Shift = {
  id: string;
  date: string;
  start: string;
  end: string;
  hours: number;
  rate: number;
  earnings: number;
  employer: string;
  paid: boolean;
  travelCost: number;
  [key: string]: unknown;
};

export type Profile = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  tax_region?: string | null;
  settings?: { weekStart?: "Mon" | "Sun"; currency?: string; theme?: "system" | "light" | "dark"; [key: string]: unknown } | null;
  [key: string]: unknown;
};

type ShiftState = { shifts: Shift[]; loading: boolean; loaded: boolean; error: string | null; initialCount: number | null };
/** What a change resolves to (web shiftData): `error` when it failed, `refreshError` when it saved but the list didn't reload. */
export type ChangeResult = { error: string | null; refreshError?: string | null; row?: Record<string, unknown> | null };
type ShiftStore = {
  subscribe: (l: () => void) => () => void;
  getSnapshot: () => ShiftState;
  load: () => Promise<{ error: string | null }>;
  refresh: () => Promise<{ error: string | null }>;
  create: (form: Record<string, unknown>) => Promise<ChangeResult>;
  update: (id: string, form: Record<string, unknown>) => Promise<ChangeResult>;
  remove: (id: string) => Promise<ChangeResult>;
  setPaid: (id: string, paid: boolean) => Promise<ChangeResult>;
};

type ProfileState = { profile: Profile | null; loaded: boolean; error: boolean };

export type UserData = {
  /** Shifts with earnings, oldest first (web ledger.enriched). */
  shifts: Shift[];
  shiftsLoaded: boolean;
  shiftsLoading: boolean;
  shiftsError: string | null;
  refreshShifts: () => Promise<{ error: string | null }>;
  createShift: ShiftStore["create"];
  updateShift: ShiftStore["update"];
  removeShift: ShiftStore["remove"];
  setShiftPaid: ShiftStore["setPaid"];
  profile: Profile | null;
  profileLoaded: boolean;
  profileError: boolean;
  retryProfile: () => Promise<void>;
  /**
   * Save profile columns and/or a settingsPatch of only the changed keys
   * (web useProfile.save). Resolves to an error message or null.
   */
  saveProfile: (updates: Record<string, unknown>) => Promise<string | null>;
  /** Saved employers (profile settings), as on the web. */
  employers: Employer[];
  /** Remember an employer for next time. Resolves to an error message or null. */
  addEmployer: (e: Employer) => Promise<string | null>;
};

export type Employer = { id?: string; name: string; rate: number; [key: string]: unknown };
const NO_EMPLOYERS: Employer[] = [];

const DataContext = createContext<UserData | null>(null);

/** Fetch the profile, creating it on first sign in, as the web app does. */
async function loadProfile(supabase: SupabaseClient, user: User): Promise<{ ok: boolean; profile: Profile | null }> {
  const current = await getProfile(supabase, user.id);
  if (current.error) return { ok: false, profile: null }; // never create a duplicate after a failed read
  if (current.profile) return { ok: true, profile: current.profile as Profile };
  // First sign in: the name and tax region travel in the sign up metadata.
  // The database records consent itself (D6) and ignores the client's copy.
  const created = await createProfile(supabase, user.id, profileFieldsFromUser(user));
  return { ok: !created.error, profile: (created.profile as Profile | null) ?? null };
}

export function DataProvider({ supabase, user, children }: { supabase: SupabaseClient; user: User; children: ReactNode }) {
  const store = useMemo(() => createShiftData(supabase, user.id) as unknown as ShiftStore, [supabase, user.id]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const [prof, setProf] = useState<ProfileState>({ profile: null, loaded: false, error: false });

  // The session's user object is replaced on every token refresh; only a
  // different user id should reload anything.
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const userId = user.id;

  const fetchProfile = useCallback(async () => {
    const r = await loadProfile(supabase, userRef.current);
    setProf((p) => ({ profile: r.profile ?? p.profile, loaded: true, error: !r.ok }));
  }, [supabase]);

  useEffect(() => {
    let active = true;
    store.load();
    loadProfile(supabase, userRef.current).then((r) => {
      if (active) setProf({ profile: r.profile, loaded: true, error: !r.ok });
    });
    // Coming back to the app shows up to date figures.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") store.refresh();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [store, supabase, userId]);

  const saveProfile = useCallback(
    async (updates: Record<string, unknown>) => {
      let r: { profile: unknown; error: unknown };
      try {
        r = await saveProfileUpdates(supabase, userRef.current.id, updates);
      } catch (e) {
        return e instanceof Error ? e.message : "Couldn't save your changes.";
      }
      if (r.error) return String(r.error);
      if (r.profile) setProf((p) => ({ ...p, profile: r.profile as Profile }));
      return null;
    },
    [supabase],
  );

  const employers = (prof.profile?.settings?.employers as Employer[] | undefined) ?? NO_EMPLOYERS;
  // The server merges a settings patch atomically (update_my_settings), so a
  // stale copy can't overwrite other settings, including the Zero+ ones.
  const addEmployer = useCallback(
    async (emp: Employer) => {
      const r = await saveProfileUpdates(supabase, userRef.current.id, { settingsPatch: { employers: [...employers, emp] } });
      if (r.error) return r.error as string;
      if (r.profile) setProf((p) => ({ ...p, profile: r.profile as Profile }));
      return null;
    },
    [supabase, employers],
  );

  // Money is shown in the currency chosen in the profile (web useAppearance).
  const currency = prof.profile?.settings?.currency || "GBP";
  setCurrency(currency);

  const shifts = useMemo(() => enrichShifts(state.shifts) as Shift[], [state.shifts]);

  const value = useMemo<UserData>(
    () => ({
      shifts,
      shiftsLoaded: state.loaded,
      shiftsLoading: state.loading,
      shiftsError: state.error,
      refreshShifts: store.refresh,
      createShift: store.create,
      updateShift: store.update,
      removeShift: store.remove,
      setShiftPaid: store.setPaid,
      profile: prof.profile,
      profileLoaded: prof.loaded,
      profileError: prof.error,
      retryProfile: fetchProfile,
      saveProfile,
      employers,
      addEmployer,
    }),
    [shifts, state.loaded, state.loading, state.error, store, prof, fetchProfile, saveProfile, employers, addEmployer],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useUserData(): UserData {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useUserData must be used inside DataProvider");
  return ctx;
}
