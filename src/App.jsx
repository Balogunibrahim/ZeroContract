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
import { calcHours, enrichShifts, summariseShifts } from "./lib/finance/shifts";
import { todayISO } from "./lib/finance/dates";
import { taxEstimateForShifts, taxYearGross } from "./lib/finance/tax";
import { saveProfileUpdates, newProfileRow } from "./services/profileService";
import { workplacesFrom, addWorkplace, removeWorkplace } from "./lib/workplaces";
import { createIdleTimer } from "./lib/idleTimer";
import { newId } from "./lib/ids";
import { signOutThisDevice, signOutEverywhere } from "./services/authService";
import { applyTheme, setCurrency } from "./theme";

function Spinner() {
  return <LoadingScreen label="Loading your ledger" />;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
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

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      if (["SIGNED_OUT", "TOKEN_REFRESHED", "SIGNED_IN", "USER_UPDATED"].includes(event)) {
        setAuthLoading(false);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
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
  const [shifts, setShifts] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingShift, setEditingShift] = useState(null);
  // ZC 061: the shift whose details sheet is open (by id, so it refreshes after saves).
  const [detailId, setDetailId] = useState(null);
  const [detailBusy, setDetailBusy] = useState(false);
  // ZC 091: the latest payslip check this session, for Zero. Memory only.
  const [lastPayslipCheck, setLastPayslipCheck] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showOnboarding, setShowOnboarding] = useState(false);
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

  // Fetch shifts and the profile (creating the profile on first sign in).
  // No React state changes here; applyLoad() puts the result on screen.
  const fetchAll = async () => {
    try {
      const [{ data: shiftsData, error: shiftsError }, { data: profileData }] = await Promise.all([
        supabase.from("shifts").select("*").order("date", { ascending: true }),
        supabase.from("profiles").select("*").eq("id", session.user.id).single(),
      ]);
      if (shiftsError) throw shiftsError;

      const mapped = shiftsData
        ? shiftsData.map((s) => ({
            id: s.id,
            date: s.date,
            start: s.start_time?.slice(0, 5),
            end: s.end_time?.slice(0, 5),
            hours: Number(s.hours),
            rate: Number(s.rate),
            payday: s.payday,
            paid: s.paid,
            notes: s.notes || "",
            travelCost: Number(s.travel_cost || 0),
            workAddress: s.work_address || "",
            distanceKm: s.distance_km ? Number(s.distance_km) : null,
            employer: s.employer || "",
            travelMode: s.travel_mode || null,
          }))
        : null;

      let loadedProfile = profileData || null;
      if (!profileData) {
        // Build the profile either from the pending signup form (email signup)
        // or from provider metadata (Google / Apple / Facebook sign-in).
        const pending = sessionStorage.getItem("zc_pending_profile");
        let fields;
        if (pending) {
          fields = JSON.parse(pending);
        } else {
          const meta = session.user.user_metadata || {};
          const fullName = (meta.full_name || meta.name || "").trim();
          const parts = fullName ? fullName.split(/\s+/) : [];
          const first = parts.shift() || (session.user.email ? session.user.email.split("@")[0] : "there");
          fields = {
            first_name: first,
            last_name: parts.join(" "),
            profession: "",
            tax_region: "rest_of_uk",
          };
        }
        const { data: newProfile } = await supabase
          .from("profiles")
          .insert({
            id: session.user.id,
            ...fields,
            privacy_consent: true,
            privacy_consent_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (newProfile) {
          loadedProfile = newProfile;
          sessionStorage.removeItem("zc_pending_profile");
        }
      }
      return { ok: true, shifts: mapped, profile: loadedProfile, firstRun: !!shiftsData && shiftsData.length === 0 };
    } catch {
      return { ok: false };
    }
  };

  const applyLoad = (r) => {
    if (!r.ok) {
      setLoadError(true);
    } else {
      setLoadError(false);
      if (r.shifts) setShifts(r.shifts);
      if (r.profile) setProfile(r.profile);
      if (r.firstRun) setShowOnboarding(true);
    }
    setLoaded(true);
  };

  const loadAll = async () => applyLoad(await fetchAll());

  // Load once on mount (fetch in the effect, set state when it resolves).
  // useEffectEvent (React 19.2) reads the latest functions without making
  // them dependencies, so this never re-runs on re-render.
  const fetchOnMount = useEffectEvent(() => fetchAll());
  const showOnMount = useEffectEvent((r) => applyLoad(r));
  useEffect(() => {
    let active = true;
    fetchOnMount().then((r) => { if (active) showOnMount(r); });
    return () => { active = false; };
  }, []);

  const [showPaywall, setShowPaywall] = useState(false);
  const [paywallReason, setPaywallReason] = useState("");
  const [upgradeToast, setUpgradeToast] = useState("");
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
    const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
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
      const hours = calcHours(form.start, form.end);
      const row = {
        user_id: session.user.id,
        date: form.date,
        start_time: form.start,
        end_time: form.end,
        hours,
        rate: parseFloat(form.rate) || 0,
        payday: form.payday || null,
        paid: !!form.paid,
        notes: form.notes,
        travel_cost: parseFloat(form.travelCost) || 0,
        work_address: form.workAddress ? form.workAddress.trim() : null,
        distance_km: form.distanceKm || null,
        employer: form.employer ? form.employer.trim() : null,
        travel_mode: form.travelMode || null,
      };
      const { error } = editingShift
        ? await supabase.from("shifts").update(row).eq("id", editingShift.id)
        : await supabase.from("shifts").insert(row);
      if (error) throw error;

      // Always remember the employer so it can be reused next time.
      const empName = row.employer;
      const empRate = row.rate;
      if (empName && empRate > 0 && !employers.some((e) => e.name.toLowerCase() === empName.toLowerCase())) {
        try { await addEmployer({ id: newId(), name: empName, rate: empRate }); } catch { /* non-fatal: the shift is saved; the employer can be added next time */ }
      }

      await loadAll();
      closeForm();
    } catch {
      setSaveError("Couldn't save your shift. Check your connection and try again.");
    }
    setSaving(false);
  };

  const handleDelete = async (id) => {
    try {
      const { error } = await supabase.from("shifts").delete().eq("id", id);
      if (!error) await loadAll();
    } catch {
      // Unchanged behaviour: a failed delete leaves the list as it was, so the
      // shift is still shown and the user can try again.
    }
  };

  // ZC 082: mark the shifts a matching payslip covers as paid, in one update.
  const markShiftsPaid = async (ids) => {
    if (!ids?.length) return true;
    try {
      const { error } = await supabase.from("shifts").update({ paid: true }).in("id", ids);
      if (error) return false;
      await loadAll();
      return true;
    } catch {
      return false;
    }
  };

  const togglePaid = async (s) => {
    try {
      await supabase.from("shifts").update({ paid: !s.paid }).eq("id", s.id);
      await loadAll();
    } catch {
      // Unchanged behaviour: if the update fails the list isn't reloaded, so
      // the shift keeps its previous paid state on screen.
    }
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

    // No row existed yet — create one with the required fields, then the updates.
    const meta = session.user.user_metadata || {};
    const fullName = (meta.full_name || meta.name || "").trim();
    const first = (fullName.split(/\s+/)[0]) || (session.user.email ? session.user.email.split("@")[0] : "there");
    const { data: created, error: insErr } = await supabase
      .from("profiles")
      .insert(
        newProfileRow(
          session.user.id,
          {
            first_name: first,
            last_name: "",
            profession: "",
            privacy_consent: true,
            privacy_consent_at: new Date().toISOString(),
          },
          updates
        )
      )
      .select()
      .single();
    if (created) setProfile(created);
    return insErr ? insErr.message : null;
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
          action={<Button onClick={() => { setLoadError(false); loadAll(); }}>Try again</Button>}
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
          onMarkShiftsPaid={markShiftsPaid}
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
            setShowOnboarding(false);
            openAddShift();
          }}
          onDismiss={() => setShowOnboarding(false)}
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
