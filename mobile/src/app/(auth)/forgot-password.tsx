import { useState } from "react";
import { useRouter } from "expo-router";
import { AppText, Button, Input } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { sendPasswordReset } from "@/auth/authApi";
import { RESET_REQUEST } from "@/auth/messages";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { supabase } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setError("");
    setInfo("");
    setBusy(true);
    let failed = false;
    try {
      failed = !!(await sendPasswordReset(supabase, email)).error;
    } catch {
      failed = true;
    }
    setBusy(false);
    // Same answer whether or not the email has an account (no enumeration).
    if (failed) setError(RESET_REQUEST.failed);
    else setInfo(RESET_REQUEST.sent);
  }

  return (
    <AuthLayout title="Reset password" subtitle="We'll email you a secure link">
      <AppText muted>Enter the email you signed up with and we&apos;ll send a link to set a new password. Open the link on this phone.</AppText>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {info ? <FormMessage tone="info">{info}</FormMessage> : null}
      <Button block size="lg" raised loading={busy} disabled={!email.trim()} onPress={submit}>{busy ? "Sending…" : "Send reset link"}</Button>
      <Button variant="tertiary" onPress={() => router.replace("/sign-in")}>Back to log in</Button>
    </AuthLayout>
  );
}
