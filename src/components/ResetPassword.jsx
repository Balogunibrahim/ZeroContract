import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { updatePassword } from "../services/authService";
import { passwordUpdateMessage } from "../lib/authErrors";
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

export default function ResetPassword({ onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) { setError("Passwords don't match."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    setBusy(true);
    let error;
    try {
      ({ error } = await updatePassword(supabase, password));
    } catch (err) {
      error = err;
    }
    if (error) {
      setError(passwordUpdateMessage(error));
      setBusy(false);
    } else {
      setInfo("Password updated — taking you to your ledger…");
      setTimeout(() => onDone(), 1800);
    }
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
          {info && <p style={{ fontFamily: FONTS.body, color: COLORS.brand, fontSize: 12.5, margin: "0 0 var(--zc-space-3)", lineHeight: 1.45, background: COLORS.tint, borderRadius: "var(--zc-radius-sm)", padding: "var(--zc-space-2) var(--zc-space-3)" }}>{info}</p>}
          <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.7 : 1 }}>{busy ? "Updating…" : "Set new password"}</button>
        </form>
      </div>
    </main>
  );
}
