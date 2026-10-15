import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { updatePassword } from "../services/authService";
import { AUTH_MESSAGES, passwordUpdateMessage, isRecoverySessionMissing } from "../lib/authErrors";
import { Button, Input } from "./ui";
import AuthLayout from "./auth/AuthLayout";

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

  // Leave once only: the automatic redirect may already have fired by the time
  // the button is pressed (clearTimeout can't undo a timer that has run).
  const left = useRef(false);
  const goToLedger = () => {
    if (left.current) return;
    left.current = true;
    clearTimeout(redirect.current);
    onDone();
  };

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
    <AuthLayout title="Set a new password" subtitle="Almost done — choose a new password">
      {expired ? (
        <>
          <p role="alert" className="zc-auth__alert">{AUTH_MESSAGES.resetLinkExpired}</p>
          <Button block size="lg" raised onClick={onLogin}>Back to log in</Button>
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          <Input label="New password" aria-label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
          <Input label="Confirm new password" aria-label="Confirm new password" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {error && <p role="alert" className="zc-auth__alert">{error}</p>}
          {info && <p role="status" className="zc-auth__info">{info}</p>}
          {done ? (
            <Button block size="lg" raised onClick={goToLedger}>Go to your ledger</Button>
          ) : (
            <Button type="submit" block size="lg" raised disabled={busy}>{busy ? "Updating…" : "Set new password"}</Button>
          )}
        </form>
      )}
    </AuthLayout>
  );
}
