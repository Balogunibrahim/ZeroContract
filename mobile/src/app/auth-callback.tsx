// Where email links land (zerocontract://auth-callback?flow=...&code=...).
// Exchanges the one time code for a session on this device, then the root
// layout shows the app, or the new password screen for a reset link.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Linking from "expo-linking";
import { Button, LoadingScreen } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { exchangeCode } from "@/auth/authApi";
import { parseCallback } from "@/auth/links";
import { LINK_MESSAGES } from "@/auth/messages";

export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const url = Linking.useLinkingURL();
  const { supabase, beginRecovery, endRecovery } = useAuth();
  const result = useMemo(() => parseCallback(params, url), [params, url]);
  const recovery = result.flow === "recovery";
  const [failed, setFailed] = useState(false);
  const handled = useRef(false); // a code works once: never exchange it twice

  useEffect(() => {
    if (result.kind === "none") {
      if (url) router.replace("/"); // opened without a link to finish
      return; // on a cold start, wait for the URL
    }
    if (result.kind !== "code" || handled.current) return;
    handled.current = true;
    // Mark recovery before the session exists, so the app never opens
    // between the exchange and the new password screen.
    if (recovery) beginRecovery();
    const fail = () => {
      if (recovery) endRecovery();
      setFailed(true);
    };
    exchangeCode(supabase, result.code)
      .then(({ error }) => (error ? fail() : router.replace(recovery ? "/reset-password" : "/")))
      .catch(fail);
  }, [result, recovery, url, supabase, beginRecovery, endRecovery, router]);

  // An expired or used link comes back with error details instead of a code.
  const problem =
    result.kind === "error"
      ? { message: recovery ? LINK_MESSAGES.resetExpired : LINK_MESSAGES.confirmExpired, recovery }
      : failed
        ? { message: recovery ? LINK_MESSAGES.resetOtherDevice : LINK_MESSAGES.confirmedLogIn, recovery }
        : null;

  if (!problem) return <LoadingScreen label="Checking your link" />;
  return (
    <AuthLayout title={problem.recovery ? "Reset link" : "Confirm your email"}>
      <FormMessage tone="error">{problem.message}</FormMessage>
      {problem.recovery ? (
        <Button block size="lg" raised onPress={() => router.replace("/forgot-password")}>Get a new reset link</Button>
      ) : null}
      <Button block size="lg" variant={problem.recovery ? "outline" : "primary"} onPress={() => router.replace("/sign-in")}>Back to log in</Button>
    </AuthLayout>
  );
}
