import { useState, useEffect, useEffectEvent, useMemo, useRef } from "react";
import { WifiOff, ArrowLeft } from "lucide-react";
import { supabase } from "./lib/supabaseClient";
import AuthScreen from "./components/AuthScreen";
import PrivacyPolicy from "./components/PrivacyPolicy";
import ResetPassword from "./components/ResetPassword";
import AppShell from "./components/layout/AppShell";
import { resolveScreen, documentTitle } from "./app/navigation";
import AddShiftForm from "./components/AddShiftForm";
import ShiftDetails from "./components/work/ShiftDetails";
import HomeTab from "./tabs/HomeTab";
import PlannerTab from "./tabs/PlannerTab";
import MoneyTab from "./tabs/MoneyTab";
import TravelTab from "./tabs/TravelTab";
import ProfileTab from "./tabs/ProfileTab";
import ZeroTab from "./tabs/ZeroTab";
import OnboardingWelcome from "./components/OnboardingWelcome";
import { LoadingScreen, Modal, Button, Toast, ToastRegion, EmptyState } from "./components/ui";
import Paywall from "./components/Paywall";
import IntroSplash from "./components/IntroSplash";
import Landing from "./components/Landing";
import { enrichShifts, summariseShifts } from "./lib/finance/shifts";
import { todayISO } from "./lib/finance/dates";
import { taxEstimateForShifts, taxYearGross } from "./lib/finance/tax";
import { saveProfileUpdates, getProfile, createProfile, profileFieldsFromUser } from "./services/profileService";
import { workplacesFrom, addWorkplace, removeWorkplace } from "./lib/workplaces";
import { createIdleTimer } from "./lib/idleTimer";
import { newId } from "./lib/ids";
import { useShiftData } from "./features/shifts/useShiftData";
import { signOutThisDevice, signOutEverywhere } from "./services/authService";
import { useAuth } from "./features/auth/useAuth";
import { applyTheme, setCurrency } from "./theme";

function Spinner() {
  return <LoadingScreen label="Loading your ledger" />;
}

export default function App() {
  const { session, loading: authLoading } = useAuth();
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const isPasswordReset = useState(() => window.location.hash.includes("type=recovery"))[0];
  const [introDone, setIntroDone] = useState(() => {
    try { return sessionStorage.getItem("zc_intro") === "1"; } catch { return true; }
  });
  const intro = !introDone ? (
    <IntroSplash onDone={() => { try { sessionStorage.setItem("zc_intro", "1"); } catch { /* ignore */ } setIntroDone(true); }} />
  ) : null;
  const [authEntry, setAuthEntry] = useState(null); // null = landing, "login" | "signup" = show auth

  useEffect(() => {
    const handleOnline = () => setOffline(false);
    const handleOffline = () => setOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (authLoading) return <>{intro}<Spinner /></>;

  if (isPasswordReset && session) {
    return (
      <>
        {intro}
        {showPrivacy && <PrivacyPolicy onClose={() => setShowPrivacy(false)} />}
        <ResetPassword onDone={() => window.history.replaceState(null, "", window.location.pathname)} />
      </>
    );
  }

  return (
    <>
      {intro}
      {showPrivacy && <PrivacyPolicy onClose={() => setShowPrivacy(false)} />}
      {!session ? (
        authEntry ? (
          <AuthScreen onShowPrivacy={() => setShowPrivacy(true)} initialMode={authEntry} />
        ) : (
          <Landing onLogin={() => setAuthEntry("login")} onSignup={() => setAuthEntry("signup")} />
        )
      ) : (
        <MainApp session={session} onShowPrivacy={() => setShowPrivacy(true)} offline={offline} />
      )}
    </>
  );
}

// A change went through but the list couldn't reload (ZC 014).
const REFRESH_ERROR = "Couldn't refresh your shifts. Your change was saved; check your connection.";

// Stable empty list, so memoised values that depend on employers don't
// recompute on every render when there are none.
const NO_EMPLOYERS = [];

function MainApp({ session, onShowPrivacy, offline }) {
  const [activeTab, setActiveTab] = useState("home");
  // ZC 033: every navigation goes through go(). Old ids ("planner") resolve
  // to their V2 screen; switching screens starts at the top of the page.
  const go = (target) => {
    const next = resolveScreen(target);
    setActiveTab(next);
    if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
  };
  useEffect(() => {
    document.title = documentTitle(activeTab);
  }, [activeTab]);
  // ZC 014: shifts, with loading, error and refresh states, come from the
  // shift data hook; App only loads the profile itself.
  const shiftData = useShiftData(session.user.id);
  const shifts = shiftData.shifts;
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingShift, setEditingShift] = useState(null);
  // ZC 061: the shift whose details sheet is open (by id, so it refreshes after saves).
  const [detailId, setDetailId] = useState(null);
  const [detailBusy, setDetailBusy] = useState(false);
  // ZC 091: the latest payslip check this session, for Zero. Memory only.
  const [lastPayslipCheck, setLastPayslipCheck] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [idleWarning, setIdleWarning] = useState(false);
  const resetIdle = useRef(() => {});

  // Apply theme + currency preferences (from profile.settings).
  const themePref = profile?.settings?.theme || "system";
  const currencyPref = profile?.settings?.currency || "GBP";
  setCurrency(currencyPref);
  useEffect(() => {
    applyTheme(themePref);
    if (themePref === "system" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onChange = () => applyTheme("system");
      mq.addEventListener?.("change", onChange);
      return () => mq.removeEventListener?.("change", onChange);
    }
  }, [themePref]);

  // ZC 112: sign out after 30 minutes of inactivity while the app is on
  // screen, with a 1 minute warning. Backgrounding the app (switching apps,
  // locking the phone) pauses the count and never signs you out. Automatic
  // sign outs end this device's session only, not your other devices.
  useEffect(() => {
    const idle = createIdleTimer({
      onWarn: () => setIdleWarning(true),
      onActive: () => setIdleWarning(false),
      onExpire: () => { setIdleWarning(false); signOutThisDevice(supabase); },
    });
    resetIdle.current = () => idle.activity();
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"];
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last > 2000) { last = now; idle.activity(); }
    };
    const onVis = () => (document.visibilityState === "hidden" ? idle.pause() : idle.resume());
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVis);
    if (document.visibilityState === "hidden") idle.pause(); else idle.resume();
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVis);
      idle.stop();
    };
  }, []);

  // Fetch the profile (creating it on first sign in). No React state
  // changes here; applyProfile() puts the result on screen.
  const fetchProfile = async () => {
    const current = await getProfile(supabase, session.user.id);
    if (current.error) return { ok: false }; // don't create a duplicate profile on a failed read
    if (current.profile) return { ok: true, profile: current.profile };
    // First sign in: create the profile from the pending sign up form
    // (email sign up) or the sign in provider's details.
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem("zc_pending_profile") || "null"); } catch { pending = null; }
    const created = await createProfile(supabase, session.user.id, profileFieldsFromUser(session.user, pending));
    if (created.profile) sessionStorage.removeItem("zc_pending_profile");
    return { ok: true, profile: created.profile };
  };

  const applyProfile = (r) => {
    setProfileError(!r.ok);
    if (r.ok && r.profile) setProfile(r.profile);
    setProfileLoaded(true);
  };

  const loadProfile = async () => applyProfile(await fetchProfile());

  // Load the profile once on mount (fetch in the effect, set state when it
  // resolves). useEffectEvent (React 19.2) reads the latest functions
  // without making them dependencies. Shifts load in useShiftData.
  const fetchOnMount = useEffectEvent(() => fetchProfile());
  const showOnMount = useEffectEvent((r) => applyProfile(r));
  useEffect(() => {
    let active = true;
    fetchOnMount().then((r) => { if (active) showOnMount(r); });
    return () => { active = false; };
  }, []);

  // The first screen waits for both. A failed first load shows the error
  // screen; a failed refresh later keeps the shifts on screen.
  const loaded = profileLoaded && (shiftData.loaded || shiftData.error !== null);
  const loadError = profileError || (!shiftData.loaded && shiftData.error !== null);
  const retryLoad = () => {
    setProfileError(false);
    loadProfile();
    shiftData.refresh();
  };
  // Welcome for an account with no shifts when the app opened.
  const showOnboarding = shiftData.initialCount === 0 && !onboardingDismissed;

  const [showPaywall, setShowPaywall] = useState(false);
  const [paywallReason, setPaywallReason] = useState("");
  const [upgradeToast, setUpgradeToast] = useState("");
  // ZC 011: failures are shown instead of silently ignored.
  const showError = (msg) => {
    setUpgradeToast(msg);
    setTimeout(() => setUpgradeToast(""), 6000);
  };
  const openPaywall = (reason) => { setPaywallReason(reason || ""); setShowPaywall(true); };

  const manageBilling = async () => {
    try {
      const { data } = await supabase.functions.invoke("billing-portal", { body: {} });
      if (data?.url) { window.location.href = data.url; return; }
      setUpgradeToast(data?.message || "Couldn't open billing right now.");
      setTimeout(() => setUpgradeToast(""), 5000);
    } catch {
      setUpgradeToast("Couldn't open billing right now.");
      setTimeout(() => setUpgradeToast(""), 5000);
    }
  };

  const refreshProfile = async () => {
    const { profile: data } = await getProfile(supabase, session.user.id);
    if (data) setProfile(data);
    return data;
  };

  // Handle the return from Stripe Checkout (?checkout=success|cancel). The webhook
  // may lag a second or two, so poll the profile until zeroPlus flips on.
  // Runs once on mount; useEffectEvent gives it the latest refreshProfile.
  const refreshAfterCheckout = useEffectEvent(() => refreshProfile());
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("checkout");
    if (!result) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (result !== "success") return;
    let tries = 0;
    const poll = async () => {
      tries += 1;
      const p = await refreshAfterCheckout();
      if (p?.settings?.zeroPlus) {
        setUpgradeToast("You're on Zero+ 🎉 Unlimited Zero and the payslip checker are unlocked.");
        setTimeout(() => setUpgradeToast(""), 6000);
      } else if (tries < 6) {
        setTimeout(poll, 1500);
      } else {
        setUpgradeToast("Payment received — your Zero+ access will appear shortly.");
        setTimeout(() => setUpgradeToast(""), 6000);
      }
    };
    poll();
  }, []);

  const resetFormState = () => {
    setEditingShift(null);
    setSaveError("");
  };

  const openAddShift = () => {
    resetFormState();
    setShowForm(true);
  };
  const openEditShift = (s) => {
    setDetailId(null);
    setEditingShift(s);
    setShowForm(true);
  };
  const openShiftDetails = (s) => setDetailId(s.id);
  const closeForm = () => {
    setShowForm(false);
    resetFormState();
  };

  const handleSave = async (form) => {
    if (!form.date || !form.rate) {
      setSaveError("Date and hourly rate are required.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const { row, error, refreshError } = editingShift
        ? await shiftData.update(editingShift.id, form)
        : await shiftData.create(form);
      if (error) throw new Error(error);
      if (refreshError) showError(REFRESH_ERROR);

      // Always remember the employer so it can be reused next time.
      const empName = row.employer;
      const empRate = row.rate;
      if (empName && empRate > 0 && !employers.some((e) => e.name.toLowerCase() === empName.toLowerCase())) {
        try { await addEmployer({ id: newId(), name: empName, rate: empRate }); } catch { /* non-fatal: the shift is saved; the employer can be added next time */ }
      }

      closeForm();
    } catch {
      setSaveError("Couldn't save your shift. Check your connection and try again.");
    }
    setSaving(false);
  };

  const handleDelete = async (id) => {
    const { error, refreshError } = await shiftData.remove(id);
    if (error) showError(error);
    else if (refreshError) showError(REFRESH_ERROR);
  };

  // ZC 082: mark the shifts a matching payslip covers as paid, in one update.
  // Returns true when saved; the payslip checker shows its own message on false.
  const markShiftsPaidAndReload = async (ids) => {
    const { error } = await shiftData.markPaid(ids);
    return !error;
  };

  const togglePaid = async (s) => {
    const { error, refreshError } = await shiftData.setPaid(s.id, !s.paid);
    if (error) showError(error);
    else if (refreshError) showError(REFRESH_ERROR);
  };

  // `updates` holds plain profile columns plus an optional `settingsPatch`
  // containing ONLY the settings keys that changed. The server merges the
  // patch atomically, so a stale copy of settings can't overwrite other keys
  // (including the Stripe controlled ones, which the database also blocks).
  const saveProfile = async (updates) => {
    let result;
    try {
      result = await saveProfileUpdates(supabase, session.user.id, updates);
    } catch (e) {
      return e.message;
    }
    if (result.error) return result.error;
    if (result.profile) {
      setProfile(result.profile);
      return null;
    }

    // No row existed yet: create one with the starting fields, then the updates.
    const created = await createProfile(supabase, session.user.id, profileFieldsFromUser(session.user), updates);
    if (created.profile) setProfile(created.profile);
    return created.error;
  };

  const employers = profile?.settings?.employers || NO_EMPLOYERS;
  // Saved workplaces (ZC 150): profiles.settings.workplaces, same settings route.
  const workplaces = useMemo(() => workplacesFrom(profile?.settings), [profile]);
  const saveWorkplace = async (input) => {
    const res = addWorkplace(workplaces, input);
    if (res.error) return { error: res.error };
    const err = await saveProfile({ settingsPatch: { workplaces: res.list } });
    if (err) return { error: "Couldn't save that workplace. Check your connection and try again." };
    return { workplace: res.workplace };
  };
  const deleteWorkplace = async (id) => saveProfile({ settingsPatch: { workplaces: removeWorkplace(workplaces, id) } });
  const addEmployer = async (emp) => {
    const next = [...employers, emp];
    await saveProfile({ settingsPatch: { employers: next } });
    return next;
  };

  const today = todayISO();
  // All money maths lives in src/lib/finance (pure, tested functions).
  const enriched = useMemo(() => enrichShifts(shifts), [shifts]);
  const detailShift = detailId == null ? null : enriched.find((s) => s.id === detailId) || null;
  const {
    past, future, totalEarned, totalUnpaid, nextPayday,
    allEarnings, totalTravelCost, totalHours,
  } = summariseShifts(enriched, today);
  const taxEstimate = taxEstimateForShifts(enriched, profile, today); // current UK tax year only
  const shiftsWithTravel = enriched.filter((s) => s.travelCost > 0).sort((a, b) => (a.date < b.date ? 1 : -1));

  // Employers for the picker: saved list + any employer ever used on a shift
  // (most recent rate wins for shift-derived ones), deduped by name.
  const employerOptions = useMemo(() => {
    const byName = new Map();
    employers.forEach((e) => byName.set(e.name.toLowerCase(), { ...e }));
    [...enriched]
      .filter((s) => s.employer)
      .sort((a, b) => (a.date < b.date ? 1 : -1)) // most recent first
      .forEach((s) => {
        const key = s.employer.toLowerCase();
        if (!byName.has(key)) byName.set(key, { name: s.employer, rate: s.rate });
      });
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [employers, enriched]);

  if (!loaded) return <Spinner />;

  if (loadError) {
    return (
      <div style={{ minHeight: "100svh", display: "grid", placeItems: "center", background: "var(--zc-color-bg)" }}>
        <EmptyState
          icon={<WifiOff size={26} />}
          title="Couldn't load your data"
          description="Check your internet connection and try again."
          action={<Button onClick={retryLoad}>Try again</Button>}
        />
      </div>
    );
  }

  return (
    <AppShell
      screen={activeTab}
      onNavigate={go}
      banner={offline && (
        <div role="status" style={{ background: "var(--zc-color-warning-bg)", color: "var(--zc-color-warning)", padding: "10px 16px", textAlign: "center", fontSize: "var(--zc-text-small)", fontWeight: 600 }}>
          No internet connection. Changes will sync when you're back online.
        </div>
      )}
    >

      {activeTab === "home" && (
        <HomeTab
          firstName={profile?.first_name || ""}
          shifts={enriched}
          weekStart={profile?.settings?.weekStart || "Mon"}
          onAddShift={openAddShift}
          onViewShift={openShiftDetails}
          onNavigate={go}
        />
      )}
      {activeTab === "work" && (
        <PlannerTab future={future} past={past} onEdit={openShiftDetails} onDelete={handleDelete} onTogglePaid={togglePaid} employers={employerOptions} profile={profile} onAddShift={openAddShift} />
      )}
      {activeTab === "zero" && (
        <ZeroTab
          firstName={profile?.first_name || ""}
          shifts={enriched}
          taxEstimate={taxEstimate}
          totalEarned={totalEarned}
          totalUnpaid={totalUnpaid}
          nextPayday={nextPayday}
          profile={profile}
          onUpgrade={() => openPaywall("Unlimited questions to Zero, plus the payslip checker.")}
          lastPayslipCheck={lastPayslipCheck}
        />
      )}
      {activeTab === "money" && (
        <MoneyTab
          profile={profile}
          taxEstimate={taxEstimate}
          baselineEarnings={taxYearGross(enriched, today)}
          shifts={enriched}
          employers={employerOptions}
          onUpgrade={() => openPaywall("Catch underpayment against the shifts you logged.")}
          travelTotal={totalTravelCost}
          travelShiftCount={shiftsWithTravel.length}
          onOpenTravel={() => go("travel")}
          onReviewUnpaid={() => go("work")}
          onMarkShiftsPaid={markShiftsPaidAndReload}
          onPayslipChecked={setLastPayslipCheck}
        />
      )}
      {activeTab === "travel" && (
        <>
          <div className="zc-subpage-bar">
            <Button variant="tertiary" iconLeft={<ArrowLeft size={18} aria-hidden="true" />} onClick={() => go("money")}>
              Back to Money
            </Button>
          </div>
          <TravelTab shiftsWithTravel={shiftsWithTravel} totalTravelCost={totalTravelCost} totalEarnings={allEarnings} totalHours={totalHours} />
        </>
      )}
      {activeTab === "profile" && (
        <ProfileTab
          profile={profile}
          session={session}
          onSave={saveProfile}
          workplaces={workplaces}
          onSaveWorkplace={saveWorkplace}
          onDeleteWorkplace={deleteWorkplace}
          onShowPrivacy={onShowPrivacy}
          onLogout={() => signOutThisDevice(supabase)}
          onLogoutEverywhere={() => signOutEverywhere(supabase)}
          onUpgrade={() => openPaywall("Unlock unlimited Zero and the payslip checker.")}
          onManageBilling={manageBilling}
        />
      )}

      {showOnboarding && (
        <OnboardingWelcome
          firstName={profile?.first_name || ""}
          onAddShift={() => {
            setOnboardingDismissed(true);
            openAddShift();
          }}
          onDismiss={() => setOnboardingDismissed(true)}
        />
      )}


      {showPaywall && <Paywall reason={paywallReason} onClose={() => setShowPaywall(false)} />}

      {upgradeToast && (
        <ToastRegion>
          <Toast tone={upgradeToast.startsWith("Couldn't") ? "danger" : "success"} onClose={() => setUpgradeToast("")}>{upgradeToast}</Toast>
        </ToastRegion>
      )}

      {detailShift && (
        <ShiftDetails
          shift={detailShift}
          today={today}
          busy={detailBusy}
          onClose={() => setDetailId(null)}
          onEdit={openEditShift}
          onTogglePaid={async (s) => { setDetailBusy(true); await togglePaid(s); setDetailBusy(false); }}
          onDelete={async (s) => { setDetailId(null); await handleDelete(s.id); }}
        />
      )}

      {showForm && (
        <AddShiftForm
          editingShift={editingShift}
          homeAddress={profile?.home_address || ""}
          lastWorkAddress={[...enriched].reverse().find((s) => s.workAddress)?.workAddress || ""}
          shifts={enriched}
          employers={employerOptions}
          onAddEmployer={addEmployer}
          workplaces={workplaces}
          onSaveWorkplace={saveWorkplace}
          autoTravel={profile?.settings?.travelAuto ?? true}
          onSave={handleSave}
          onClose={closeForm}
          saving={saving}
          saveError={saveError}
        />
      )}

      <Modal
        open={idleWarning}
        onClose={() => resetIdle.current()}
        title="Still there?"
        description="You've been inactive for a while. For your security we'll sign you out in a minute."
        footer={
          <>
            <Button block size="lg" onClick={() => resetIdle.current()}>Stay signed in</Button>
            <Button block variant="tertiary" onClick={() => signOutThisDevice(supabase)}>Sign out now</Button>
          </>
        }
      />
    </AppShell>
  );
}
