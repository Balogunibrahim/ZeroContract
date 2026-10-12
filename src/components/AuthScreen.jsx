import { useEffect, useRef, useState } from "react";
import { Mail } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { createProfile, profileFieldsFromUser } from "../services/profileService";
import { signInWithEmail, signUpWithEmail, signInWithProvider, sendPasswordReset, resendSignupEmail } from "../services/authService";
import { AUTH_MESSAGES, signupErrorMessage, loginErrorMessage } from "../lib/authErrors";
import { COLORS, FONTS } from "../theme";
import { Button, Input, Select } from "./ui";
import AuthLayout from "./auth/AuthLayout";
import PasswordInput from "./auth/PasswordInput";
import { validateSignup, MIN_PASSWORD, RESEND_COOLDOWN } from "./auth/signup";

// Google and Apple sign in are not enabled in Supabase yet, so the buttons
// are hidden. The provider code and authService.signInWithProvider stay as
// they are; set this to true once a provider is turned on.
const SHOW_SOCIAL_SIGN_IN = false;

const linkBtn = {
  minHeight: 44, // ZC 133
  display: "inline-flex",
  alignItems: "center",
  border: "none",
  background: "none",
  color: COLORS.brand,
  cursor: "pointer",
  fontWeight: 600,
  fontFamily: FONTS.body,
  fontSize: 12.5,
  padding: 0,
};

async function oauth(provider) {
  const { error } = await signInWithProvider(supabase, provider, window.location.origin);
  return error ? error.message : null;
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.6 6.1 29.6 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.2C29.2 35.3 26.7 36 24 36c-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.6l6.3 5.2C41.9 35.3 44 30 44 24c0-1.3-.1-2.3-.4-3.5z" />
    </svg>
  );
}
function AppleIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="#111" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.42 2.2-1.24 3-.87.86-2 1.53-3.16 1.44-.12-1.14.44-2.34 1.19-3.09.83-.85 2.2-1.47 3.21-1.35zM20.6 17.02c-.55 1.27-.82 1.84-1.53 2.96-.99 1.57-2.39 3.52-4.12 3.53-1.54.02-1.94-1-4.03-.99-2.09.01-2.52 1.01-4.06.99-1.73-.02-3.05-1.78-4.04-3.35C-.02 15.9-.4 10.6 1.8 7.82c1.03-1.32 2.66-2.16 4.2-2.16 1.57 0 2.56 1.02 3.86 1.02 1.26 0 2.03-1.02 3.85-1.02 1.37 0 2.83.75 3.86 2.04-3.39 1.86-2.84 6.7.03 8.32z" />
    </svg>
  );
}
function SocialBtn({ label, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{ flex: 1, height: 48, borderRadius: "var(--zc-radius-md)", border: `1px solid ${COLORS.border}`, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
    >
      {children}
    </button>
  );
}

function SocialRow() {
  const [err, setErr] = useState("");
  const go = async (p) => {
    setErr("");
    const msg = await oauth(p);
    if (msg) setErr("Couldn't start sign-in. This provider may not be enabled yet.");
  };
  return (
    <div style={{ marginTop: "var(--zc-space-4)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-3)", marginBottom: "var(--zc-space-3)" }}>
        <div style={{ flex: 1, height: 1, background: COLORS.border }} />
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", color: COLORS.label }}>or continue with</span>
        <div style={{ flex: 1, height: 1, background: COLORS.border }} />
      </div>
      <div style={{ display: "flex", gap: "var(--zc-space-2)" }}>
        <SocialBtn label="Continue with Google" onClick={() => go("google")}><GoogleIcon /></SocialBtn>
        <SocialBtn label="Continue with Apple" onClick={() => go("apple")}><AppleIcon /></SocialBtn>
      </div>
      {err && <p role="alert" style={{ fontFamily: FONTS.body, color: COLORS.danger, fontSize: 12, margin: "var(--zc-space-2) 0 0", lineHeight: 1.45 }}>{err}</p>}
    </div>
  );
}

function ErrorMsg({ msg }) {
  if (!msg) return null;
  return <p role="alert" className="zc-auth__alert">{msg}</p>;
}
function InfoMsg({ msg }) {
  if (!msg) return null;
  return <p role="status" className="zc-auth__info">{msg}</p>;
}

export default function AuthScreen({ onShowPrivacy, initialMode }) {
  const [mode, setMode] = useState(initialMode === "signup" ? "signup" : "login");
  const [email, setEmail] = useState(""); // shared across login/signup so the address carries over
  const switchTo = (m) => setMode(m);

  if (mode === "signup") return <SignupForm onSwitch={switchTo} onShowPrivacy={onShowPrivacy} email={email} setEmail={setEmail} />;
  if (mode === "forgot") return <ForgotForm onSwitch={switchTo} email={email} setEmail={setEmail} />;
  if (mode === "confirm") return <ConfirmScreen onSwitch={switchTo} email={email} />;
  return <LoginForm onSwitch={switchTo} onShowPrivacy={onShowPrivacy} email={email} setEmail={setEmail} />;
}

function LoginForm({ onSwitch, onShowPrivacy, email, setEmail }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    let error;
    try {
      ({ error } = await signInWithEmail(supabase, email, password));
    } catch (err) {
      error = err;
    }
    if (error) {
      const m = String(error?.message ?? "").toLowerCase();
      if (m.includes("invalid login") || m.includes("invalid credentials")) {
        // Supabase gives the same error for "no account" and "wrong password",
        // and so do we: saying which would reveal who has an account (audit S2).
        setError(AUTH_MESSAGES.loginInvalid);
      } else if (m.includes("email not confirmed")) {
        setError("You haven't confirmed your email yet. Check your inbox for a confirmation link.");
      } else {
        setError(loginErrorMessage(error));
      }
    }
    setBusy(false);
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to see your earnings">
      <form onSubmit={handleSubmit}>
        <Input label="Email" aria-label="Email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <PasswordInput label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="zc-auth__forgot">
          <button type="button" className="zc-auth__link zc-auth__link--quiet" onClick={() => onSwitch("forgot")}>Forgot password?</button>
        </div>
        <ErrorMsg msg={error} />
        <Button type="submit" block size="lg" raised disabled={busy}>{busy ? "Logging in…" : "Log in"}</Button>
      </form>
      {SHOW_SOCIAL_SIGN_IN && <SocialRow />}
      <p className="zc-auth__footer">
        New here? <button type="button" className="zc-auth__link" onClick={() => onSwitch("signup")}>Create an account</button>
      </p>
      <p className="zc-auth__footer">
        <button type="button" className="zc-auth__link zc-auth__link--quiet" onClick={onShowPrivacy}>Privacy Policy</button>
      </p>
    </AuthLayout>
  );
}

function SignupForm({ onSwitch, onShowPrivacy, email, setEmail }) {
  const [firstName, setFirstName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [taxRegion, setTaxRegion] = useState("rest_of_uk");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const inFlight = useRef(false); // blocks a second submit before the button re-renders disabled

  // Editing a field clears its own error; the rest stay until the next submit.
  const edit = (key, set) => (e) => {
    set(e.target.type === "checkbox" ? e.target.checked : e.target.value);
    if (errors[key]) setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current) return;
    setError("");
    const found = validateSignup({ firstName, email, password, confirm, consent });
    setErrors(found);
    if (Object.keys(found).length) {
      setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    let data, signUpError;
    try {
      ({ data, error: signUpError } = await signUpWithEmail(supabase, email, password, { firstName, taxRegion }));
    } catch (err) {
      signUpError = err ?? new Error("");
    }
    // Never show the raw error: a 5xx from Supabase Auth arrives as "{}".
    if (signUpError || !data) {
      setError(signupErrorMessage(signUpError));
      inFlight.current = false;
      setBusy(false);
      return;
    }

    const fields = { first_name: firstName.trim(), last_name: "", profession: "", tax_region: taxRegion };
    sessionStorage.setItem("zc_pending_profile", JSON.stringify(fields));

    if (data.session && data.user) {
      // If this fails, the app creates the profile on first load from the
      // pending sign up details saved above, so the user isn't blocked.
      try {
        await createProfile(supabase, data.user.id, profileFieldsFromUser(data.user, fields));
      } catch {
        // Non blocking, as before: the account exists and the profile is retried on load.
      }
    } else {
      onSwitch("confirm");
    }
    inFlight.current = false;
    setBusy(false);
  };

  const pwHint = password.length >= MIN_PASSWORD ? "✓ At least 8 characters" : "At least 8 characters";
  const confirmHint = confirm && confirm === password ? "✓ Passwords match" : undefined;

  return (
    <AuthLayout title="Create account" subtitle="Start tracking in two minutes">
      <form ref={formRef} onSubmit={handleSubmit} noValidate>
        <Input label="First name" aria-label="First name" autoComplete="given-name" autoCapitalize="words" required value={firstName} onChange={edit("firstName", setFirstName)} error={errors.firstName} />
        <Input label="Email" aria-label="Email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={edit("email", setEmail)} placeholder="you@example.com" error={errors.email} />
        <PasswordInput label="Password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={edit("password", setPassword)} hint={pwHint} error={errors.password} />
        <PasswordInput label="Confirm password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={confirm} onChange={edit("confirm", setConfirm)} hint={confirmHint} error={errors.confirm} />
        <Select label="Tax region" aria-label="Tax region" value={taxRegion} onChange={(e) => setTaxRegion(e.target.value)} hint="Used for your tax estimates. You can change it later in Profile.">
          <option value="rest_of_uk">England, Wales &amp; NI</option>
          <option value="scotland">Scotland</option>
          <option value="skip">Rather not say</option>
        </Select>
        <div className="zc-field">
          <label className="zc-auth__consent">
            <input type="checkbox" checked={consent} onChange={edit("consent", setConsent)} aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? "signup-consent-error" : undefined} />
            <span>
              I've read and accept the{" "}
              <button type="button" className="zc-auth__link zc-auth__link--inline" onClick={onShowPrivacy}>Privacy Policy</button>.
            </span>
          </label>
          {errors.consent && <p className="zc-field__error" id="signup-consent-error">{errors.consent}</p>}
        </div>
        <ErrorMsg msg={error} />
        <Button type="submit" block size="lg" raised disabled={busy}>{busy ? "Creating account…" : "Create account"}</Button>
        <p className="zc-auth__intro zc-auth__intro--center">We'll email you a link to confirm your address before you can log in.</p>
      </form>
      {SHOW_SOCIAL_SIGN_IN && (
        <>
          <SocialRow />
          <p style={{ textAlign: "center", fontSize: 11.5, color: COLORS.label, marginTop: "var(--zc-space-3)", lineHeight: 1.5 }}>
            By continuing with Google or Apple you agree to the{" "}
            <button type="button" onClick={onShowPrivacy} style={{ ...linkBtn, fontSize: 11.5 }}>Privacy Policy</button>.
          </p>
        </>
      )}
      <p className="zc-auth__footer">
        Already have an account? <button type="button" className="zc-auth__link" onClick={() => onSwitch("login")}>Log in</button>
      </p>
    </AuthLayout>
  );
}

function ForgotForm({ onSwitch, email, setEmail }) {
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); setInfo("");
    setBusy(true);
    const { error } = await sendPasswordReset(supabase, email, window.location.origin + "/reset-password");
    if (error) setError("Something went wrong. Please try again in a few minutes.");
    else setInfo("If that email has an account, a reset link is on its way. Check your inbox and spam folder.");
    setBusy(false);
  };

  return (
    <AuthLayout title="Reset password" subtitle="We'll email you a secure link">
      <form onSubmit={handleSubmit}>
        <p className="zc-auth__intro">
          Enter the email you signed up with and we'll send a link to set a new password.
        </p>
        <Input label="Email" aria-label="Email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <ErrorMsg msg={error} />
        <InfoMsg msg={info} />
        <Button type="submit" block size="lg" raised disabled={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
      </form>
      <p className="zc-auth__footer">
        <button type="button" className="zc-auth__link" onClick={() => onSwitch("login")}>← Back to log in</button>
      </p>
    </AuthLayout>
  );
}

/** Message for a failed resend. Supabase rate limits resends. */
function resendErrorMessage(err) {
  const status = Number(err?.status) || 0;
  const code = String(err?.code || "").toLowerCase();
  if (status === 429 || code.includes("rate_limit")) return "Too many emails requested. Please wait a few minutes, then try again.";
  return "Couldn't send the email. Check your connection and try again.";
}

function ConfirmScreen({ onSwitch, email }) {
  // A confirmation email was just sent, so the first resend waits too.
  const [wait, setWait] = useState(RESEND_COOLDOWN);
  const [sending, setSending] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false); // one email per tap, even on a fast double tap
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    if (inFlight.current || wait > 0 || !email) return;
    inFlight.current = true;
    setSending(true); setInfo(""); setError("");
    let err;
    try {
      ({ error: err } = await resendSignupEmail(supabase, email));
    } catch (e) {
      err = e;
    }
    if (err) setError(resendErrorMessage(err));
    else setInfo("If a sign up is waiting for confirmation, we've sent another link.");
    inFlight.current = false;
    setSending(false);
    setWait(RESEND_COOLDOWN);
  };

  return (
    <AuthLayout title="Check your email" subtitle="One more step to finish">
      <div className="zc-auth__center">
        <span className="zc-auth__icon" aria-hidden="true"><Mail size={34} strokeWidth={1.8} /></span>
        <p role="status" className="zc-auth__lead">{AUTH_MESSAGES.confirmEmail}</p>
        <p className="zc-auth__intro">
          {email ? <>If <strong className="zc-auth__email">{email}</strong> can be used for a new account, a confirmation link is on its way.</> : "If that email can be used for a new account, a confirmation link is on its way."}
          {" "}Tap the link to confirm, then come back and log in.
        </p>
        <p className="zc-auth__intro">Can't find it? Check your spam or junk folder.</p>
      </div>
      {info && <p role="status" className="zc-auth__info">{info}</p>}
      <ErrorMsg msg={error} />
      <Button variant="outline" block size="lg" disabled={sending || wait > 0 || !email} onClick={resend}>
        {sending ? "Sending…" : wait > 0 ? `Resend email in ${wait}s` : "Resend email"}
      </Button>
      <Button block size="lg" raised onClick={() => onSwitch("login")}>Back to log in</Button>
      <p className="zc-auth__footer">
        <button type="button" className="zc-auth__link" onClick={() => onSwitch("signup")}>Use a different email</button>
      </p>
    </AuthLayout>
  );
}
