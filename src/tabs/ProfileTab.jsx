import { useState, useEffect, useRef, useId, cloneElement, isValidElement } from "react";
import {
  PoundSterling,
  Clock,
  Bell,
  CreditCard,
  MapPin,
  Settings as SettingsIcon,
  ChevronRight,
  Building2,
  Plus,
  Landmark,
} from "lucide-react";
import {
  getCurrentSubscriptionStatus,
  enablePushNotifications,
  disablePushNotifications,
  isIOS,
  isStandalone,
} from "../utils/pushNotifications";
import { attachAutocomplete } from "../utils/mapsUtils";
import PostcodeLookup from "../components/PostcodeLookup";
import { Modal as Dialog, Button, Page } from "../components/ui";
import { COLORS, FONTS, cardStyle, formatMoney } from "../theme";
import { ScreenLabel, LogoMark } from "../components/brand";
import { useModalBehaviour } from "../components/ui";
import EmployerTaxSettings from "../components/EmployerTaxSettings";
import DeleteAccount from "../components/DeleteAccount";
import { taxSettingsLine, formatTaxDate } from "../lib/employerTaxDisplay";
import { taxProfileOn, hasTaxProfile } from "../lib/finance/employerTax";
import { todayISO } from "../lib/finance/dates";

export default function ProfileTab({ profile, session, onSave, onShowPrivacy, onLogout, onLogoutEverywhere, onDeleteAccount, onUpgrade, onManageBilling, workplaces = [], onSaveWorkplace, onDeleteWorkplace, lookupPostcode, pendingCount = 0, billingBusy = false, employers = [], onSaveEmployerTax }) {
  const [taxFor, setTaxFor] = useState(null); // employer whose tax settings are open (ZC 160)
  const today = todayISO();
  const isPlus = !!profile?.settings?.zeroPlus;
  const email = session?.user?.email || "—";
  const firstName = profile?.first_name || "";
  const lastName = profile?.last_name || "";
  const displayName = `${firstName} ${lastName}`.trim() || "Your account";
  const initial = (firstName || email || "?").charAt(0).toUpperCase();

  // Settings live in profiles.settings (jsonb). Keep a local optimistic mirror.
  // When a new profile arrives, reset the mirror during render (React's
  // "adjusting state when a prop changes" pattern) rather than in an effect.
  const [local, setLocal] = useState(profile?.settings || {});
  const [mirroredProfile, setMirroredProfile] = useState(profile);
  if (profile !== mirroredProfile) {
    setMirroredProfile(profile);
    setLocal(profile?.settings || {});
  }

  const [modal, setModal] = useState(null); // 'profile' | 'pay' | 'overtime' | 'prefs'
  const [pushStatus, setPushStatus] = useState("checking");
  const [pushErr, setPushErr] = useState("");
  const [removing, setRemoving] = useState(null);
  // ZC 112: "Sign out" ends this device's session only; "Sign out everywhere"
  // is a separate, confirmed action.
  const [signOutErr, setSignOutErr] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [confirmEverywhere, setConfirmEverywhere] = useState(false);
  const [everywhereErr, setEverywhereErr] = useState("");
  const [everywhereBusy, setEverywhereBusy] = useState(false);
  const signOut = async () => {
    setSignOutErr("");
    setSigningOut(true);
    const err = await onLogout?.();
    setSigningOut(false);
    if (err) setSignOutErr("Couldn't sign out. Check your connection and try again.");
  };
  const signOutEverywhere = async () => {
    setEverywhereErr("");
    setEverywhereBusy(true);
    const err = await onLogoutEverywhere?.();
    setEverywhereBusy(false);
    if (err) setEverywhereErr(err);
  };
  const [wpErr, setWpErr] = useState("");

  const removeWorkplace = async (w) => {
    setWpErr("");
    setRemoving(w.id);
    const err = await onDeleteWorkplace?.(w.id);
    setRemoving(null);
    if (err) setWpErr(`Couldn't remove ${w.name}. Try again.`);
  };

  useEffect(() => {
    getCurrentSubscriptionStatus().then(setPushStatus);
  }, []);

  // --- persistence helpers ---
  // ZC 132: optimistic, but a failed save is put back and explained instead
  // of leaving a switch showing a setting that wasn't saved.
  const [settingErr, setSettingErr] = useState("");
  const persistSettings = async (patch) => {
    setSettingErr("");
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, local[k]]));
    setLocal((prev) => ({ ...prev, ...patch })); // optimistic
    const err = await onSave({ settingsPatch: patch }); // only the changed keys
    if (err) setLocal((prev) => ({ ...prev, ...before }));
    return err; // dialogs show it themselves
  };
  const toggleSetting = async (patch) => {
    const err = await persistSettings(patch);
    if (err) setSettingErr("Couldn't save that setting. Check your connection and try again.");
  };

  const shiftRemindersOn = pushStatus === "subscribed";
  const iosNotInstalled = isIOS() && !isStandalone();

  const toggleShiftReminders = async () => {
    setPushErr("");
    try {
      if (shiftRemindersOn) {
        await disablePushNotifications(session?.user?.id);
        setPushStatus("not-subscribed");
      } else {
        await enablePushNotifications(session?.user?.id);
        setPushStatus("subscribed");
      }
    } catch (e) {
      setPushErr(e.message || "Couldn't change reminders.");
    }
  };

  const weeklyOn = local.weeklySummary ?? true;
  const travelOn = local.travelAuto ?? true;

  // --- derived subtitles ---
  const paySub =
    local.baseRate
      ? `Base ${formatMoney(local.baseRate)}${local.nightRate ? ` · nights ${formatMoney(local.nightRate)}` : ""}`
      : "Set your hourly rates";
  const otSub = local.otMultiplier
    ? `${local.otMultiplier}x after ${local.otAfterHours || 8} hours`
    : "Not set up yet";
  const prefsSub = "Currency, week start, theme";

  return (
    <Page size="narrow">
      <ScreenLabel>Account</ScreenLabel>
      <h1 className="zc-h1" style={{ margin: "var(--zc-space-1) 0 var(--zc-space-5)" }}>Settings</h1>

      {/* Profile card */}
      <button onClick={() => setModal("profile")} style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-5) var(--zc-space-5)", width: "100%", display: "flex", alignItems: "center", gap: "var(--zc-space-4)", cursor: "pointer", textAlign: "left", marginBottom: "var(--zc-space-6)" }}>
        <div
          style={{
            width: 60,
            height: 60,
            flex: "0 0 60px",
            borderRadius: "var(--zc-radius-card)",
            background: "linear-gradient(135deg,#0A7B57,#0B3D2E)",
            color: "#fff",
            display: "grid",
            placeItems: "center",
            fontFamily: FONTS.display,
            fontWeight: 700,
            fontSize: 24,
          }}
        >
          {initial}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: FONTS.display, fontSize: 22, fontWeight: 700, color: COLORS.ink, letterSpacing: "-0.01em" }}>
            {displayName}
          </div>
          <div style={{ fontFamily: FONTS.body, fontSize: 14, color: COLORS.inkSoft, marginTop: 2, wordBreak: "break-word" }}>
            {email}
          </div>
        </div>
      </button>

      {/* EARNINGS */}
      <Section title="Earnings">
        <Row icon={PoundSterling} title="Pay rates" subtitle={paySub} onClick={() => setModal("pay")} right={<ChevronRight size={18} color={COLORS.label} />} first />
        <Row icon={Clock} title="Overtime rules" subtitle={otSub} onClick={() => setModal("overtime")} right={<ChevronRight size={18} color={COLORS.label} />} />
      </Section>

      {/* EMPLOYERS: tax settings per employer (ZC 160). Free for everyone. */}
      {onSaveEmployerTax && employers.length > 0 && (
        <Section title="Employers and tax">
          {employers.map((e, i) => {
            const current = taxProfileOn(e, today);
            const upcoming = !current && hasTaxProfile(e);
            const subtitle = current
              ? `${taxSettingsLine(current)}${current.effectiveFrom ? ` · from ${formatTaxDate(current.effectiveFrom)}` : ""}`
              : upcoming ? "Tax settings start later" : "Set up tax settings";
            return (
              <Row
                key={e.name}
                icon={Landmark}
                title={e.name}
                subtitle={subtitle}
                onClick={() => setTaxFor(e)}
                right={<ChevronRight size={18} color={COLORS.label} />}
                first={i === 0}
              />
            );
          })}
        </Section>
      )}

      {/* WORKPLACES (ZC 150) */}
      {onSaveWorkplace && (
        <Section title="Workplaces">
          {workplaces.length > 0 && (
            <ul className="zc-workplace-list" style={{ marginTop: "calc(-1 * var(--zc-space-2))" }}>
              {workplaces.map((w, i) => (
                <li key={w.id} style={i === 0 ? { borderTop: "none" } : undefined}>
                  <span className="zc-workplace-list__text">
                    <span className="zc-workplace-list__name">{w.name}</span>
                    <span className="zc-workplace-list__address">{w.address}</span>
                  </span>
                  <button
                    type="button"
                    className="zc-btn zc-btn--tertiary zc-btn--sm"
                    onClick={() => removeWorkplace(w)}
                    disabled={removing === w.id}
                    aria-label={`Remove ${w.name}`}
                  >
                    <span>{removing === w.id ? "Removing…" : "Remove"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Row
            icon={workplaces.length ? Plus : Building2}
            title="Add a workplace"
            subtitle={workplaces.length ? "Find it by postcode" : "Save where you work to add shifts faster"}
            onClick={() => setModal("workplace")}
            right={<ChevronRight size={18} color={COLORS.label} />}
            first={workplaces.length === 0}
          />
        </Section>
      )}
      {wpErr && <p role="alert" style={{ fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.danger, margin: "calc(-1 * var(--zc-space-3)) 2px var(--zc-space-5)" }}>{wpErr}</p>}

      {/* REMINDERS */}
      <Section title="Reminders">
        <Row
          icon={Bell}
          title="Shift reminders"
          subtitle={iosNotInstalled ? "Add to home screen to enable" : "1 hour before each shift"}
          first
          right={<Switch label="Shift reminders" on={shiftRemindersOn} onClick={toggleShiftReminders} disabled={iosNotInstalled || pushStatus === "checking" || pushStatus === "denied"} />}
        />
        <Row icon={CreditCard} title="Weekly earnings summary" subtitle="Sundays at 6pm" right={<Switch label="Weekly earnings summary" on={weeklyOn} onClick={() => toggleSetting({ weeklySummary: !weeklyOn })} />} />
        <Row icon={MapPin} title="Travel & maps" subtitle="Auto estimate journey cost" right={<Switch label="Travel & maps" on={travelOn} onClick={() => toggleSetting({ travelAuto: !travelOn })} />} />
      </Section>
      {pushErr && <p role="alert" style={{ fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.danger, margin: "calc(-1 * var(--zc-space-3)) 2px var(--zc-space-5)" }}>{pushErr}</p>}
      {settingErr && <p role="alert" style={{ fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.danger, margin: "calc(-1 * var(--zc-space-3)) 2px var(--zc-space-5)" }}>{settingErr}</p>}

      {/* ACCOUNT */}
      <Section title="Account">
        <Row icon={SettingsIcon} title="Preferences" subtitle={prefsSub} onClick={() => setModal("prefs")} right={<ChevronRight size={18} color={COLORS.label} />} first />
      </Section>

      <Section title="Subscription">
        {isPlus ? (
          <Row
            icon={CreditCard}
            title="Zero+ · active"
            subtitle={billingBusy ? "Opening billing…" : "Manage or cancel your subscription"}
            onClick={() => !billingBusy && onManageBilling && onManageBilling()}
            right={<ChevronRight size={18} color={COLORS.label} />}
            first
          />
        ) : (
          <Row
            icon={CreditCard}
            title="Go Zero+"
            subtitle="Unlimited Zero + payslip checker · £2.99/mo"
            onClick={() => onUpgrade && onUpgrade()}
            right={<span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, color: COLORS.deep, background: COLORS.gold, padding: "3px var(--zc-space-2)", borderRadius: "var(--zc-radius-xs)" }}>ZERO+</span>}
            first
          />
        )}
      </Section>

      {/* Sign out: this device only (ZC 112) */}
      {pendingCount > 0 && (
        <p role="note" className="zc-card zc-card--warning zc-card--compact" style={{ margin: "0 0 var(--zc-space-3)", fontSize: "var(--zc-text-small)" }}>
          <strong>{pendingCount} shift{pendingCount === 1 ? " hasn't" : "s haven't"} uploaded yet.</strong> Signing out removes {pendingCount === 1 ? "it" : "them"} from this device. Go online first to keep {pendingCount === 1 ? "it" : "them"}.
        </p>
      )}
      <button
        onClick={signOut}
        disabled={signingOut}
        style={{
          ...cardStyle,
          borderRadius: "var(--zc-radius-card)",
          width: "100%",
          minHeight: 64,
          padding: "var(--zc-space-4) var(--zc-space-4)",
          textAlign: "center",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 2,
        }}
      >
        <span style={{ fontFamily: FONTS.display, fontSize: 16, fontWeight: 700, color: COLORS.danger }}>{signingOut ? "Signing out…" : "Sign out"}</span>
        <span style={{ fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkSoft }}>Sign out of this device</span>
      </button>
      {signOutErr && <p role="alert" style={{ fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.danger, margin: "var(--zc-space-2) 2px 0" }}>{signOutErr}</p>}
      {onLogoutEverywhere && (
        <div style={{ textAlign: "center", marginTop: "var(--zc-space-2)" }}>
          <Button variant="tertiary" onClick={() => { setEverywhereErr(""); setConfirmEverywhere(true); }}>
            Sign out everywhere
          </Button>
        </div>
      )}
      <Dialog
        open={confirmEverywhere}
        onClose={() => !everywhereBusy && setConfirmEverywhere(false)}
        title="Sign out everywhere?"
        description="This signs you out on this device and on every other phone, tablet or computer where you use Zero Contract. Other devices lose access as soon as their current sign in expires, usually within the hour. You'll need to sign in again on each device."
        footer={
          <>
            {everywhereErr && <p className="zc-field__error" role="alert">{everywhereErr}</p>}
            <Button block size="lg" variant="danger" loading={everywhereBusy} onClick={signOutEverywhere}>Sign out everywhere</Button>
            <Button block variant="tertiary" onClick={() => setConfirmEverywhere(false)} disabled={everywhereBusy}>Cancel</Button>
          </>
        }
      />

      {/* ZC 113: permanently delete the account (server side). */}
      {onDeleteAccount && <DeleteAccount onDelete={onDeleteAccount} isPlus={isPlus} />}

      <div style={{ textAlign: "center", marginTop: "var(--zc-space-3)" }}>
        <button onClick={onShowPrivacy} style={{ minHeight: 44, padding: "0 var(--zc-space-3)", border: "none", background: "none", color: COLORS.inkSoft, fontFamily: FONTS.body, fontSize: 12.5, textDecoration: "underline", cursor: "pointer" }}>
          Privacy Policy
        </button>
      </div>

      {/* Footer */}
      <div style={{ textAlign: "center", marginTop: "var(--zc-space-8)" }}>
        <div style={{ display: "grid", placeItems: "center", marginBottom: "var(--zc-space-2)" }}>
          <LogoMark size={34} />
        </div>
        <div style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 18, letterSpacing: "-0.01em", color: COLORS.ink }}>
          Zero<span style={{ color: COLORS.brand }}>Contract</span>
        </div>
        <div style={{ fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.label, marginTop: "var(--zc-space-1)" }}>Version 1.0.0</div>
      </div>

      {/* --- Modals --- */}
      {modal === "profile" && (
        <ProfileEditor
          initial={{ firstName, lastName, profession: profile?.profession || "", homeAddress: profile?.home_address || "" }}
          lookup={lookupPostcode}
          onClose={() => setModal(null)}
          onSubmit={async (v) => onSave({ first_name: v.firstName.trim(), last_name: v.lastName.trim(), profession: v.profession.trim(), home_address: v.homeAddress.trim() })}
        />
      )}
      {modal === "workplace" && (
        <WorkplaceEditor
          lookup={lookupPostcode}
          onClose={() => setModal(null)}
          onSubmit={async (v) => {
            const res = await onSaveWorkplace(v);
            return res?.error || null;
          }}
        />
      )}
      {taxFor && (
        <EmployerTaxSettings
          employer={taxFor}
          today={today}
          onClose={() => setTaxFor(null)}
          onSave={(input, effectiveFrom) => onSaveEmployerTax(taxFor, input, effectiveFrom)}
        />
      )}
      {modal === "pay" && (
        <PayEditor
          initial={{ baseRate: local.baseRate || "", nightRate: local.nightRate || "" }}
          onClose={() => setModal(null)}
          onSubmit={(v) => persistSettings({ baseRate: num(v.baseRate), nightRate: num(v.nightRate) })}
        />
      )}
      {modal === "overtime" && (
        <OvertimeEditor
          initial={{ otMultiplier: local.otMultiplier || "1.5", otAfterHours: local.otAfterHours || "8" }}
          onClose={() => setModal(null)}
          onSubmit={(v) => persistSettings({ otMultiplier: num(v.otMultiplier), otAfterHours: num(v.otAfterHours) })}
        />
      )}
      {modal === "prefs" && (
        <PrefsEditor
          initial={{
            currency: local.currency || "GBP",
            weekStart: local.weekStart || "Mon",
            theme: local.theme || "system",
            taxRegion: profile?.tax_region || "rest_of_uk",
            otherIncome: String(profile?.other_income || "0"),
            taxCode: local.taxCode || "",
            employment: local.employment || "employed",
            studentLoan: local.studentLoan || "none",
            pensionPct: local.pensionPct != null ? String(local.pensionPct) : "",
          }}
          onClose={() => setModal(null)}
          onSubmit={async (v) => {
            const patch = {
              currency: v.currency,
              weekStart: v.weekStart,
              theme: v.theme,
              taxCode: v.taxCode ? v.taxCode.trim() : "",
              employment: v.employment,
              studentLoan: v.studentLoan,
              pensionPct: num(v.pensionPct),
            };
            setLocal((prev) => ({ ...prev, ...patch }));
            return onSave({ tax_region: v.taxRegion, other_income: num(v.otherIncome), settingsPatch: patch });
          }}
        />
      )}
    </Page>
  );
}

const num = (v) => parseFloat(v) || 0;

// ---------- layout pieces ----------

const sectionLabel = {
  fontFamily: FONTS.body,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 1.5,
  textTransform: "uppercase",
  color: COLORS.label,
};

function Section({ title, children }) {
  return (
    <div style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", overflow: "hidden", marginBottom: "var(--zc-space-5)" }}>
      <div style={{ padding: "var(--zc-space-4) var(--zc-space-5) var(--zc-space-3)" }}>
        <span style={sectionLabel}>{title}</span>
      </div>
      {children}
    </div>
  );
}

function Row({ icon: Icon, title, subtitle, onClick, right, first }) {
  const inner = (
    <>
      <div style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: "var(--zc-radius-md)", background: COLORS.tint, color: COLORS.brand, display: "grid", placeItems: "center" }}>
        <Icon size={20} strokeWidth={1.9} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONTS.body, fontSize: 15.5, fontWeight: 600, color: COLORS.ink }}>{title}</div>
        {subtitle && <div style={{ fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkSoft, marginTop: 2, wordBreak: "break-word" }}>{subtitle}</div>}
      </div>
      {right}
    </>
  );
  const base = {
    display: "flex",
    alignItems: "center",
    gap: "var(--zc-space-3)",
    padding: "var(--zc-space-4) var(--zc-space-4)",
    borderTop: first ? "none" : `1px solid ${COLORS.line}`,
    width: "100%",
  };
  return onClick ? (
    <button onClick={onClick} style={{ ...base, background: "none", border: "none", borderTop: base.borderTop, cursor: "pointer", textAlign: "left" }}>
      {inner}
    </button>
  ) : (
    <div style={base}>{inner}</div>
  );
}

// ZC 133: a real switch for assistive tech (role, state and name), a 44px
// tap area around the 28px track, and an off track with 3:1 contrast.
function Switch({ on, onClick, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        minWidth: 48,
        minHeight: 44,
        padding: 0,
        border: "none",
        background: "transparent",
        display: "inline-flex",
        alignItems: "center",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        flexShrink: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 48,
          height: 28,
          borderRadius: "var(--zc-radius-control)",
          background: on ? COLORS.brand : "var(--zc-color-border-strong)",
          padding: 3,
          display: "inline-flex",
          alignItems: "center",
          transition: "background 150ms",
        }}
      >
        <span style={{ width: 22, height: 22, borderRadius: "50%", background: "#fff", transform: on ? "translateX(20px)" : "translateX(0)", transition: "transform 150ms", boxShadow: "var(--zc-shadow-knob)" }} />
      </span>
    </button>
  );
}

// ---------- modal shell ----------

function Modal({ title, onClose, children, onSubmit }) {
  // ZC 133: Escape closes, focus stays inside, returns on close.
  const panelRef = useRef(null);
  const titleId = useId();
  useModalBehaviour(panelRef, { onClose });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    setSaving(true);
    setErr("");
    const msg = await onSubmit();
    setSaving(false);
    if (msg) setErr(typeof msg === "string" ? msg : "Couldn't save. Try again.");
    else onClose();
  };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(11,61,46,.35)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()} style={{ background: COLORS.bg, borderRadius: "var(--zc-radius-sheet) var(--zc-radius-sheet) 0 0", width: "100%", maxWidth: "var(--zc-content-narrow)", maxHeight: "92svh", overflowY: "auto", padding: "var(--zc-space-6) var(--zc-space-5) calc(var(--zc-space-6) + env(safe-area-inset-bottom,0px))", boxShadow: "var(--zc-shadow-sheet)" }}>
        <h2 id={titleId} className="zc-h2" style={{ marginBottom: "var(--zc-space-4)" }}>{title}</h2>
        {children}
        {err && <p role="alert" style={{ fontFamily: FONTS.body, fontSize: 13, color: COLORS.danger, margin: "var(--zc-space-3) 0 0" }}>{err}</p>}
        <div style={{ display: "flex", gap: "var(--zc-space-2)", marginTop: "var(--zc-space-4)" }}>
          <button onClick={submit} disabled={saving} style={{ flex: 1, padding: "var(--zc-space-3)", borderRadius: "var(--zc-radius-control)", border: "none", background: COLORS.deep, color: "#fff", fontFamily: FONTS.body, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            {saving ? "Saving..." : "Save"}
          </button>
          <button onClick={onClose} style={{ padding: "var(--zc-space-3) var(--zc-space-6)", borderRadius: "var(--zc-radius-control)", border: `1px solid ${COLORS.border}`, background: COLORS.card, color: COLORS.ink, fontFamily: FONTS.body, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

const fieldLabel = { fontFamily: FONTS.body, fontSize: 11, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: COLORS.label, display: "block", marginBottom: "var(--zc-space-1)" };
const input = { width: "100%", boxSizing: "border-box", padding: "var(--zc-space-3) var(--zc-space-4)", border: `1px solid ${COLORS.border}`, borderRadius: "var(--zc-radius-md)", background: COLORS.card, fontFamily: FONTS.body, fontSize: 15, color: COLORS.ink };

function Field({ label, children }) {
  const id = useId();
  const child = isValidElement(children) ? cloneElement(children, { id }) : children;
  return (
    <div style={{ marginBottom: "var(--zc-space-3)" }}>
      <label htmlFor={id} style={fieldLabel}>{label}</label>
      {child}
    </div>
  );
}

// ---------- editors ----------

function ProfileEditor({ initial, onClose, onSubmit, lookup }) {
  const [firstName, setFirstName] = useState(initial.firstName);
  const [lastName, setLastName] = useState(initial.lastName);
  const [profession, setProfession] = useState(initial.profession);
  const [homeAddress, setHomeAddress] = useState(initial.homeAddress);
  const addrRef = useRef(null);
  useEffect(() => {
    if (addrRef.current) attachAutocomplete(addrRef.current, (a) => setHomeAddress(a));
  }, []);
  return (
    <Modal title="Edit profile" onClose={onClose} onSubmit={() => onSubmit({ firstName, lastName, profession, homeAddress })}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--zc-space-3)" }}>
        <Field label="First name"><input value={firstName} onChange={(e) => setFirstName(e.target.value)} style={input} /></Field>
        <Field label="Last name"><input value={lastName} onChange={(e) => setLastName(e.target.value)} style={input} /></Field>
      </div>
      <Field label="Profession"><input value={profession} onChange={(e) => setProfession(e.target.value)} style={input} /></Field>
      <div style={{ marginBottom: "var(--zc-space-3)" }}>
        <PostcodeLookup label="Home postcode" idPrefix="zc-home-postcode" lookup={lookup} onSelect={(o) => setHomeAddress(o.address)} onManual={() => addrRef.current?.focus()} />
      </div>
      <Field label="Home address"><input ref={addrRef} placeholder="Start typing your address..." value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} style={input} /></Field>
    </Modal>
  );
}

export function WorkplaceEditor({ onClose, onSubmit, lookup }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [picked, setPicked] = useState(null);
  const addrRef = useRef(null);
  useEffect(() => {
    if (addrRef.current) attachAutocomplete(addrRef.current, (a) => setAddress(a));
  }, []);
  const submit = () => {
    const fromLookup = picked && picked.address === address.trim() ? picked : null;
    return onSubmit({ name, address, postcode: fromLookup?.postcode, lat: fromLookup?.lat, lng: fromLookup?.lng });
  };
  return (
    <Modal title="Add a workplace" onClose={onClose} onSubmit={submit}>
      <div style={{ marginBottom: "var(--zc-space-3)" }}>
        <PostcodeLookup
          label="Workplace postcode"
          idPrefix="zc-wp-postcode"
          lookup={lookup}
          onSelect={(o) => { setPicked(o); setAddress(o.address); if (!name.trim() && o.name) setName(o.name); }}
          onManual={() => addrRef.current?.focus()}
        />
      </div>
      <Field label="Address"><input ref={addrRef} placeholder="Select an address" value={address} onChange={(e) => setAddress(e.target.value)} style={input} /></Field>
      <Field label="Name"><input placeholder="e.g. Tesco Glasgow" value={name} onChange={(e) => setName(e.target.value)} style={input} maxLength={60} /></Field>
    </Modal>
  );
}

function PayEditor({ initial, onClose, onSubmit }) {
  const [baseRate, setBaseRate] = useState(initial.baseRate);
  const [nightRate, setNightRate] = useState(initial.nightRate);
  return (
    <Modal title="Pay rates" onClose={onClose} onSubmit={() => onSubmit({ baseRate, nightRate })}>
      <Field label="Base rate (£/hr)"><input type="number" step="0.01" value={baseRate} onChange={(e) => setBaseRate(e.target.value)} style={input} /></Field>
      <Field label="Night rate (£/hr)"><input type="number" step="0.01" value={nightRate} onChange={(e) => setNightRate(e.target.value)} style={input} /></Field>
    </Modal>
  );
}

function OvertimeEditor({ initial, onClose, onSubmit }) {
  const [otMultiplier, setOtMultiplier] = useState(initial.otMultiplier);
  const [otAfterHours, setOtAfterHours] = useState(initial.otAfterHours);
  return (
    <Modal title="Overtime rules" onClose={onClose} onSubmit={() => onSubmit({ otMultiplier, otAfterHours })}>
      <Field label="Multiplier (e.g. 1.5)"><input type="number" step="0.1" value={otMultiplier} onChange={(e) => setOtMultiplier(e.target.value)} style={input} /></Field>
      <Field label="After how many hours"><input type="number" step="1" value={otAfterHours} onChange={(e) => setOtAfterHours(e.target.value)} style={input} /></Field>
    </Modal>
  );
}

function PrefsEditor({ initial, onClose, onSubmit }) {
  const [currency, setCurrency] = useState(initial.currency);
  const [weekStart, setWeekStart] = useState(initial.weekStart);
  const [theme, setTheme] = useState(initial.theme);
  const [taxRegion, setTaxRegion] = useState(initial.taxRegion);
  const [otherIncome, setOtherIncome] = useState(initial.otherIncome);
  const [taxCode, setTaxCode] = useState(initial.taxCode || "");
  const [employment, setEmployment] = useState(initial.employment || "employed");
  const [studentLoan, setStudentLoan] = useState(initial.studentLoan || "none");
  const [pensionPct, setPensionPct] = useState(initial.pensionPct || "");
  const select = { ...input, appearance: "none", cursor: "pointer" };
  return (
    <Modal title="Preferences" onClose={onClose} onSubmit={() => onSubmit({ currency, weekStart, theme, taxRegion, otherIncome, taxCode, employment, studentLoan, pensionPct })}>
      <Field label="Currency">
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} style={select}>
          <option value="GBP">£ GBP</option>
          <option value="EUR">€ EUR</option>
          <option value="USD">$ USD</option>
        </select>
      </Field>
      <Field label="Week starts on">
        <select value={weekStart} onChange={(e) => setWeekStart(e.target.value)} style={select}>
          <option value="Mon">Monday</option>
          <option value="Sun">Sunday</option>
        </select>
      </Field>
      <Field label="Theme">
        <select value={theme} onChange={(e) => setTheme(e.target.value)} style={select}>
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </Field>

      <p style={{ ...sectionLabel, margin: "var(--zc-space-2) 0 var(--zc-space-3)" }}>For an accurate tax estimate</p>
      <Field label="Tax region">
        <select value={taxRegion} onChange={(e) => setTaxRegion(e.target.value)} style={select}>
          <option value="rest_of_uk">England, Wales or Northern Ireland</option>
          <option value="scotland">Scotland</option>
          <option value="skip">Prefer not to say</option>
        </select>
      </Field>
      <Field label="Tax code (from your payslip)"><input type="text" placeholder="e.g. 1257L" value={taxCode} onChange={(e) => setTaxCode(e.target.value.toUpperCase())} style={input} /></Field>
      <Field label="Employment">
        <select value={employment} onChange={(e) => setEmployment(e.target.value)} style={select}>
          <option value="employed">Employed (PAYE)</option>
          <option value="self_employed">Self-employed</option>
        </select>
      </Field>
      <Field label="Student loan">
        <select value={studentLoan} onChange={(e) => setStudentLoan(e.target.value)} style={select}>
          <option value="none">None</option>
          <option value="plan1">Plan 1</option>
          <option value="plan2">Plan 2</option>
          <option value="plan4">Plan 4 (Scotland)</option>
          <option value="plan5">Plan 5</option>
          <option value="postgrad">Postgraduate</option>
        </select>
      </Field>
      <Field label="Pension contribution (%)"><input type="number" step="0.5" min="0" placeholder="e.g. 5" value={pensionPct} onChange={(e) => setPensionPct(e.target.value)} style={input} /></Field>
      <Field label="Other annual income (£)"><input type="number" step="100" value={otherIncome} onChange={(e) => setOtherIncome(e.target.value)} style={input} /></Field>
    </Modal>
  );
}
