import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { updatePassword } from "../services/authService";
import { AUTH_MESSAGES, passwordUpdateMessage, isRecoverySessionMissing } from "../lib/authErrors";
import { COLORS, FONTS } from "../theme";
import { LogoLockup } from "./brand";

const SHELL_BG = "radial-gradient(120% 70% at 50% 0%,#123f30,#0d2c22 60%,#0a211a)";

const flabel = {
  fontFamily: FONTS.body,
  fontSize: 10,
  fontWeight: 600,
  letterSpacing: 1,
  textTransform: "uppercase",
  color: COLORS.label,
  display: "block",
  marginBottom: "var(--zc-space-1)",
};

const inp = {
  width: "100%",
  padding: "var(--zc-space-3) var(--zc-space-3)",
  boxSizing: "border-box",
  border: `1px solid ${COLORS.border}`,
  borderRadius: "var(--zc-radius-md)",
  background: COLORS.card,
  fontFamily: FONTS.body,
  fontSize: 14,
  color: COLORS.ink,
};

const primaryBtn = {
  width: "100%",
  padding: "var(--zc-space-4)",
  borderRadius: "var(--zc-radius-control)",
  border: "none",
  cursor: "pointer",
  background: "linear-gradient(135deg,#0A7B57,#0B3D2E)",
  color: "#fff",
  fontFamily: FONTS.body,
  fontWeight: 600,
  fontSize: 15,
  boxShadow: "var(--zc-shadow-primary)",
  marginTop: "var(--zc-space-2)",
};

const TIMED_OUT = Symbol("timed out");
const withTimeout = (promise, ms) => {
  let t;
  return Promise.race([promise, new Promise((resolve) => { t = setTimeout(() => resolve(TIMED_OUT), ms); })]).finally(() => clearTimeout(t));
};

// hasSession: false when the recovery link gave no session (expired, already
// used). onDone leaves to the ledger; onLogin goes back to log in.
export default function ResetPassword({ onDone, onLogin, hasSession = true, timeoutMs = 20000, redirectMs = 1200 }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [expired, setExpired] = useState(!hasSession);
  const inFlight = useRef(false); // blocks a second submit before the button re-renders disabled
  const redirect = useRef(null);
  useEffect(() => () => clearTimeout(redirect.current), []);

  const goToLedger = () => { clearTimeout(redirect.current); onDone(); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current || done) return;
    setError("");
    if (password !== confirm) { setError("Passwords don't match."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    inFlight.current = true;
    setBusy(true);
    let result;
    try {
      result = await withTimeout(updatePassword(supabase, password), timeoutMs);
    } catch (err) {
      result = { error: err };
    }
    inFlight.current = false;
    setBusy(false);
    if (result === TIMED_OUT) { setError(AUTH_MESSAGES.passwordUpdateTimeout); return; }
    const err = result?.error;
    if (err) {
      if (isRecoverySessionMissing(err)) setExpired(true);
      else setError(passwordUpdateMessage(err));
      return;
    }
    // Supabase confirmed the update. Show it, then go to the ledger.
    setDone(true);
    setInfo("Password updated — taking you to your ledger…");
    redirect.current = setTimeout(goToLedger, redirectMs);
  };

  return (
    <main style={{ minHeight: "100vh", background: SHELL_BG, display: "flex", alignItems: "center", justifyContent: "center", padding: "var(--zc-space-6) var(--zc-space-4)", fontFamily: FONTS.body, textAlign: "left" }}>
      <div style={{ width: "100%", maxWidth: 420, background: COLORS.bg, borderRadius: "var(--zc-radius-sheet)", overflow: "hidden", boxShadow: "var(--zc-shadow-float)" }}>
        <div style={{ background: "linear-gradient(150deg,#0B4835,#0B3D2E 75%,#092b21)", padding: "var(--zc-space-8) var(--zc-space-6) var(--zc-space-6)", color: "#fff", position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", right: -30, top: -40, width: 150, height: 150, background: "radial-gradient(circle,rgba(224,160,43,.22),transparent 70%)", borderRadius: "50%" }} />
          <div style={{ position: "relative" }}>
            <LogoLockup size={28} dark />
          </div>
          <h1 className="zc-h2" style={{ color: "inherit", margin: "var(--zc-space-4) 0 var(--zc-space-1)", position: "relative" }}>Set a new password</h1>
          <p style={{ fontSize: 12.5, color: "#BFE0D3", position: "relative", margin: 0 }}>Almost done — choose a new password</p>
        </div>

        {expired ? (
          <div style={{ padding: "var(--zc-space-5) var(--zc-space-6) var(--zc-space-6)" }}>
            <p role="alert" style={{ fontFamily: FONTS.body, color: COLORS.danger, fontSize: 12.5, margin: "0 0 var(--zc-space-3)", lineHeight: 1.45 }}>{AUTH_MESSAGES.resetLinkExpired}</p>
            <button type="button" onClick={onLogin} style={primaryBtn}>Back to log in</button>
          </div>
        ) : (
        <form onSubmit={handleSubmit} style={{ padding: "var(--zc-space-5) var(--zc-space-6) var(--zc-space-6)" }}>
          <div style={{ marginBottom: "var(--zc-space-3)" }}>
            <label style={flabel}>New password</label>
            <input aria-label="New password" className="zc-inp" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} style={inp} placeholder="At least 8 characters" />
          </div>
          <div style={{ marginBottom: "var(--zc-space-4)" }}>
            <label style={flabel}>Confirm new password</label>
            <input aria-label="Confirm new password" className="zc-inp" type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} style={inp} />
          </div>
          {error && <p role="alert" style={{ fontFamily: FONTS.body, color: COLORS.danger, fontSize: 12.5, margin: "0 0 var(--zc-space-3)", lineHeight: 1.45 }}>{error}</p>}
          {info && <p role="status" style={{ fontFamily: FONTS.body, color: COLORS.brand, fontSize: 12.5, margin: "0 0 var(--zc-space-3)", lineHeight: 1.45, background: COLORS.tint, borderRadius: "var(--zc-radius-sm)", padding: "var(--zc-space-2) var(--zc-space-3)" }}>{info}</p>}
          {done ? (
            <button type="button" onClick={goToLedger} style={primaryBtn}>Go to your ledger</button>
          ) : (
            <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.7 : 1 }}>{busy ? "Updating…" : "Set new password"}</button>
          )}
        </form>
        )}
      </div>
    </main>
  );
}
