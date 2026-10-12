// App (ZC 010): orchestration only. App decides between the sign in screens
// and the signed in app; MainApp wires the feature hooks together and picks
// the screen. Feature logic lives in src/features (auth, shifts, profile,
// billing, money) and src/services; maths in src/lib/finance.
import { useState, useEffect, Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { supabase } from "./lib/supabaseClient";
import AuthScreen from "./components/AuthScreen";
import AppShell from "./components/layout/AppShell";
import { resolveScreen, documentTitle } from "./app/navigation";
import { Spinner, ScreenStatus, OfflineBanner } from "./app/StatusViews";
import { ErrorBoundary, ScreenCrashed } from "./app/ErrorBoundary";
import { useOnlineStatus } from "./app/useOnlineStatus";
import { useNotice } from "./app/useNotice";
import AddShiftForm from "./components/AddShiftForm";
import ShiftDetails from "./components/work/ShiftDetails";
import HomeTab from "./tabs/HomeTab";
import OnboardingWelcome from "./components/OnboardingWelcome";
import { Modal, Button, Toast, ToastRegion } from "./components/ui";
import IntroSplash from "./components/IntroSplash";
import Landing from "./components/Landing";
import { PlannerTab, ZeroTab, MoneyTab, TravelTab, ProfileTab, PrivacyPolicy, Paywall, ShiftTimesheet, ResetPassword } from "./app/lazyScreens";
import { usePrefetchScreens } from "./app/usePrefetchScreens";
import { signOutThisDevice, signOutEverywhere, deleteMyAccount } from "./services/authService";
import { useAuth } from "./features/auth/useAuth";
import { useRecoveryRoute } from "./features/auth/useRecoveryRoute";
import { useIdleSignOut } from "./features/auth/useIdleSignOut";
import { useShiftData } from "./features/shifts/useShiftData";
import { useShiftEditor } from "./features/shifts/useShiftEditor";
import { useProfile } from "./features/profile/useProfile";
import { useAppearance } from "./features/profile/useAppearance";
import { useBilling } from "./features/billing/useBilling";
import { useLedger } from "./features/money/useLedger";

export default function App() {
  const { session, loading: authLoading } = useAuth();
  const [showPrivacy, setShowPrivacy] = useState(false);
  const offline = !useOnlineStatus();
  const recovery = useRecoveryRoute(); // reset email link: "type=recovery" in the hash
  const [introDone, setIntroDone] = useState(() => {
    try { return sessionStorage.getItem("zc_intro") === "1"; } catch { return true; }
  });
  const intro = !introDone ? (
    <IntroSplash onDone={() => { try { sessionStorage.setItem("zc_intro", "1"); } catch { /* ignore */ } setIntroDone(true); }} />
  ) : null;
  const [authEntry, setAuthEntry] = useState(null); // null = landing, "login" | "signup" = show auth


  if (authLoading) return <>{intro}<Spinner /></>;

  if (recovery.active) {
    return (
      <>
        {intro}
        <Suspense fallback={<Spinner />}>
          {showPrivacy && <PrivacyPolicy onClose={() => setShowPrivacy(false)} />}
          <ResetPassword hasSession={!!session && !recovery.linkFailed} onDone={recovery.leave} onLogin={() => { recovery.leave(); setAuthEntry("login"); }} />
        </Suspense>
      </>
    );
  }

  return (
    <>
      {intro}
      {showPrivacy && <Suspense fallback={null}><PrivacyPolicy onClose={() => setShowPrivacy(false)} /></Suspense>}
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
  usePrefetchScreens(); // S6: other screens load on demand; fetch them once Home is up

  // Feature state lives in hooks (ZC 010); App only wires them together.
  const notice = useNotice();
  const shiftData = useShiftData(session.user.id);
  const me = useProfile(session.user);
  const { profile } = me;
  useAppearance(profile);
  const idle = useIdleSignOut();
  const billing = useBilling({ refreshProfile: me.refresh, notify: notice.show });
  const ledger = useLedger({ shifts: shiftData.shifts, profile, employers: me.employers });
  const editor = useShiftEditor({ shiftData, employers: me.employers, addEmployer: me.addEmployer, notify: notice.show });
  // ZC 091: the latest payslip check this session, for Zero. Memory only.
  const [lastPayslipCheck, setLastPayslipCheck] = useState(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  // The first screen waits for both. A failed first load shows the error
  // screen; a failed refresh later keeps the shifts on screen.
  const loaded = me.loaded && (shiftData.loaded || shiftData.error !== null);
  const loadError = me.error || (!shiftData.loaded && shiftData.error !== null);
  const retryLoad = () => { me.retry(); shiftData.refresh(); };
  // Welcome for an account with no shifts when the app opened.
  const showOnboarding = shiftData.initialCount === 0 && !onboardingDismissed;
  const detailShift = editor.details.id == null ? null : ledger.enriched.find((s) => s.id === editor.details.id) || null;
  const [timesheetShift, setTimesheetShift] = useState(null); // ZC 175: one shift's timesheet

  // ZC 041: loading and load errors show inside the app, with Home's own states.
  const status = !loaded ? "loading" : loadError ? "error" : "ready";

  return (
    <AppShell screen={activeTab} onNavigate={go} banner={offline && <OfflineBanner />}>
      {/* ZC 132: a crash in one screen shows a way out instead of a blank page. */}
      <ErrorBoundary key={activeTab} fallback={({ reset }) => <ScreenCrashed onRetry={reset} onHome={activeTab !== "home" ? () => go("home") : null} />}>
      {activeTab === "home" && (
        <HomeTab
          firstName={profile?.first_name || ""}
          shifts={ledger.enriched}
          weekStart={profile?.settings?.weekStart || "Mon"}
          onAddShift={editor.openAdd}
          onViewShift={editor.details.open}
          onNavigate={go}
          status={status}
          refreshError={shiftData.loaded && shiftData.error !== null}
          retrying={shiftData.loading}
          onRetry={status === "error" ? retryLoad : shiftData.refresh}
          offline={offline}
          pending={shiftData.pending}
        />
      )}
      {activeTab !== "home" && status !== "ready" && <ScreenStatus status={status} offline={offline} retrying={shiftData.loading} onRetry={retryLoad} />}
      <Suspense fallback={<ScreenStatus status="loading" offline={offline} />}>
      {status === "ready" && activeTab === "work" && (
        <PlannerTab future={ledger.future} past={ledger.past} onEdit={editor.details.open} onDelete={editor.remove} onTogglePaid={editor.togglePaid} employers={ledger.employerOptions} profile={profile} onAddShift={editor.openAdd} onViewTimesheet={setTimesheetShift} pending={shiftData.pending} offline={offline} />
      )}
      {status === "ready" && activeTab === "zero" && (
        <ZeroTab
          firstName={profile?.first_name || ""}
          shifts={ledger.enriched}
          taxEstimate={ledger.taxEstimate}
          employerTax={ledger.employerTax}
          totalEarned={ledger.totalEarned}
          totalUnpaid={ledger.totalUnpaid}
          nextPayday={ledger.nextPayday}
          profile={profile}
          onUpgrade={() => billing.openPaywall("Unlimited questions to Zero, plus the payslip checker.")}
          lastPayslipCheck={lastPayslipCheck}
          onAddShift={editor.openAdd}
        />
      )}
      {status === "ready" && activeTab === "money" && (
        <MoneyTab
          profile={profile}
          taxEstimate={ledger.taxEstimate}
          baselineEarnings={ledger.taxYearGross}
          shifts={ledger.enriched}
          employers={ledger.employerOptions}
          onUpgrade={() => billing.openPaywall("Catch underpayment against the shifts you logged.")}
          travelTotal={ledger.totalTravelCost}
          travelShiftCount={ledger.shiftsWithTravel.length}
          onOpenTravel={() => go("travel")}
          onReviewUnpaid={() => go("work")}
          onMarkShiftsPaid={editor.markPaid}
          onPayslipChecked={setLastPayslipCheck}
          onAddShift={editor.openAdd}
        />
      )}
      {status === "ready" && activeTab === "travel" && (
        <>
          <div className="zc-subpage-bar">
            <Button variant="tertiary" iconLeft={<ArrowLeft size={18} aria-hidden="true" />} onClick={() => go("money")}>
              Back to Money
            </Button>
          </div>
          <TravelTab shiftsWithTravel={ledger.shiftsWithTravel} totalTravelCost={ledger.totalTravelCost} totalEarnings={ledger.allEarnings} totalHours={ledger.totalHours} onAddShift={editor.openAdd} />
        </>
      )}
      {status === "ready" && activeTab === "profile" && (
        <ProfileTab
          profile={profile}
          session={session}
          onSave={me.save}
          workplaces={me.workplaces}
          employers={ledger.employerOptions}
          onSaveEmployerTax={me.saveEmployerTax}
          onSaveWorkplace={me.saveWorkplace}
          onDeleteWorkplace={me.deleteWorkplace}
          onShowPrivacy={onShowPrivacy}
          onLogout={() => signOutThisDevice(supabase)}
          onLogoutEverywhere={() => signOutEverywhere(supabase)}
          onDeleteAccount={async () => {
            const err = await deleteMyAccount(supabase);
            // Reload to the sign in screen so no account state survives in memory.
            if (!err) window.location.replace("/");
            return err;
          }}
          onUpgrade={() => billing.openPaywall("Unlock unlimited Zero and the payslip checker.")}
          onManageBilling={billing.manageBilling}
          billingBusy={billing.billingBusy}
          pendingCount={shiftData.pending.items.length}
        />
      )}
      </Suspense>
      </ErrorBoundary>

      {showOnboarding && (
        <OnboardingWelcome
          firstName={profile?.first_name || ""}
          onAddShift={() => {
            setOnboardingDismissed(true);
            editor.openAdd();
          }}
          onDismiss={() => setOnboardingDismissed(true)}
        />
      )}

      {billing.paywall.open && <Suspense fallback={null}><Paywall reason={billing.paywall.reason} onClose={billing.closePaywall} /></Suspense>}

      {notice.notice && (
        <ToastRegion>
          <Toast tone={notice.tone} onClose={notice.clear} action={notice.action && { label: notice.action.label, run: notice.runAction }}>{notice.notice}</Toast>
        </ToastRegion>
      )}

      {detailShift && (
        <ShiftDetails
          shift={detailShift}
          today={ledger.today}
          busy={editor.details.busy}
          onClose={editor.details.close}
          onEdit={editor.openEdit}
          onTogglePaid={editor.details.togglePaid}
          onDelete={editor.details.remove}
          onViewTimesheet={(s) => { editor.details.close(); setTimesheetShift(s); }}
        />
      )}

      {timesheetShift && (
        <Suspense fallback={null}>
        <ShiftTimesheet
          shift={ledger.enriched.find((s) => s.id === timesheetShift.id) || timesheetShift}
          today={ledger.today}
          workerName={[profile?.first_name, profile?.last_name].filter(Boolean).join(" ")}
          onClose={() => setTimesheetShift(null)}
        />
        </Suspense>
      )}

      {editor.form.open && (
        <AddShiftForm
          editingShift={editor.form.editingShift}
          homeAddress={profile?.home_address || ""}
          lastWorkAddress={ledger.lastWorkAddress}
          shifts={ledger.enriched}
          employers={ledger.employerOptions}
          onAddEmployer={me.addEmployer}
          workplaces={me.workplaces}
          onSaveWorkplace={me.saveWorkplace}
          autoTravel={profile?.settings?.travelAuto ?? true}
          onSave={editor.save}
          onClose={editor.closeForm}
          saving={editor.form.saving}
          saveError={editor.form.saveError}
        />
      )}

      <Modal
        open={idle.warning}
        onClose={idle.stayActive}
        title="Still there?"
        description="You've been inactive for a while. For your security we'll sign you out in a minute."
        footer={
          <>
            <Button block size="lg" onClick={idle.stayActive}>Stay signed in</Button>
            <Button block variant="tertiary" onClick={idle.signOutNow}>Sign out now</Button>
          </>
        }
      />
    </AppShell>
  );
}
