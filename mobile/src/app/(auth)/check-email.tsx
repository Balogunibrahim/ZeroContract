import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Mail } from "lucide-react-native";
import { AppText, Button } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { resendConfirmation } from "@/auth/authApi";
import { RESEND_SENT, resendErrorMessage } from "@/auth/messages";
import { AUTH_MESSAGES, RESEND_COOLDOWN } from "@/shared";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/** After sign up: neutral wording (Supabase answers the same for any address) and a rate limited resend. */
export default function CheckEmailScreen() {
  const router = useRouter();
  const { supabase } = useAuth();
  const { colors } = useTheme();
  const { email = "" } = useLocalSearchParams<{ email?: string }>();
  // A confirmation email was just sent, so the first resend waits too.
  const [wait, setWait] = useState(RESEND_COOLDOWN);
  const [sending, setSending] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    if (inFlight.current || wait > 0 || !email) return;
    inFlight.current = true;
    setSending(true);
    setInfo("");
    setError("");
    let err: unknown = null;
    try {
      err = (await resendConfirmation(supabase, email)).error;
    } catch (e) {
      err = e;
    }
    if (err) setError(resendErrorMessage(err));
    else setInfo(RESEND_SENT);
    inFlight.current = false;
    setSending(false);
    setWait(RESEND_COOLDOWN);
  }

  return (
    <AuthLayout title="Check your email" subtitle="One more step to finish">
      <View style={styles.center}>
        <View style={[styles.icon, { backgroundColor: colors.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Mail size={34} strokeWidth={1.8} color={colors.accentText} />
        </View>
        <AppText variant="h3" accessibilityLiveRegion="polite" style={styles.text}>{AUTH_MESSAGES.confirmEmail}</AppText>
        <AppText muted style={styles.text}>
          {email ? `If ${email} can be used for a new account, a confirmation link is on its way.` : "If that email can be used for a new account, a confirmation link is on its way."} Open the link on this phone to confirm and log in.
        </AppText>
        <AppText muted style={styles.text}>Can&apos;t find it? Check your spam or junk folder.</AppText>
      </View>
      {info ? <FormMessage tone="info">{info}</FormMessage> : null}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Button variant="outline" block size="lg" loading={sending} disabled={sending || wait > 0 || !email} onPress={resend}>
        {sending ? "Sending…" : wait > 0 ? `Resend email in ${wait}s` : "Resend email"}
      </Button>
      <Button block size="lg" raised onPress={() => router.replace("/sign-in")}>Back to log in</Button>
      <Button variant="tertiary" onPress={() => router.replace("/sign-up")}>Use a different email</Button>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: space[3] },
  icon: { width: 72, height: 72, borderRadius: radius.card, alignItems: "center", justifyContent: "center" },
  text: { textAlign: "center" },
});
