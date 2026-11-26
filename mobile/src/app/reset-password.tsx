// New password after a reset link. Only reachable with a recovery session
// (root layout guard). Same rules and messages as the web ResetPassword.
import { useRef, useState } from "react";
import { Button, PasswordInput, type TextInputHandle } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { updatePassword } from "@/auth/authApi";
import { AUTH_MESSAGES, isRecoverySessionMissing, passwordUpdateMessage } from "@/shared";

/** Same as the web: after 20s the outcome is unknown, so say so rather than wait forever. */
const UPDATE_TIMEOUT_MS = 20000;
const TIMED_OUT = Symbol("timed out");
const withTimeout = <T,>(promise: Promise<T>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([promise, new Promise<typeof TIMED_OUT>((resolve) => { t = setTimeout(() => resolve(TIMED_OUT), ms); })]).finally(() => clearTimeout(t));
};

export default function ResetPasswordScreen() {
  const { supabase, endRecovery, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [expired, setExpired] = useState(false);
  const inFlight = useRef(false);
  const confirmRef = useRef<TextInputHandle>(null);

  async function submit() {
    if (inFlight.current || done) return;
    setError("");
    if (password !== confirm) { setError("Passwords don't match."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    inFlight.current = true;
    setBusy(true);
    let result: Awaited<ReturnType<typeof updatePassword>> | typeof TIMED_OUT;
    try {
      result = await withTimeout(updatePassword(supabase, password), UPDATE_TIMEOUT_MS);
    } catch (e) {
      result = { data: null, error: e as Error };
    }
    inFlight.current = false;
    setBusy(false);
    if (result === TIMED_OUT) { setError(AUTH_MESSAGES.passwordUpdateTimeout); return; }
    if (result.error) {
      if (isRecoverySessionMissing(result.error)) setExpired(true);
      else setError(passwordUpdateMessage(result.error));
      return;
    }
    setDone(true);
  }

  if (expired) {
    return (
      <AuthLayout title="Set a new password">
        <FormMessage tone="error">{AUTH_MESSAGES.resetLinkExpired}</FormMessage>
        <Button block size="lg" raised onPress={() => signOut()}>Back to log in</Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Set a new password" subtitle="Almost done — choose a new password">
      <PasswordInput
        label="New password"
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        editable={!done}
      />
      <PasswordInput
        inputRef={confirmRef}
        label="Confirm new password"
        value={confirm}
        onChangeText={setConfirm}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={submit}
        editable={!done}
      />
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {done ? (
        <>
          <FormMessage tone="info">Password updated.</FormMessage>
          {/* Leaving recovery opens the app with the session that is already signed in. */}
          <Button block size="lg" raised onPress={endRecovery}>Go to your ledger</Button>
        </>
      ) : (
        <Button block size="lg" raised loading={busy} onPress={submit}>{busy ? "Updating…" : "Set new password"}</Button>
      )}
    </AuthLayout>
  );
}
