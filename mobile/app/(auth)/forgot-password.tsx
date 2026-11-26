import { useState } from "react";
import { router } from "expo-router";
import { View, StyleSheet } from "react-native";
import { AppText, Button, Input, Screen } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

export default function ForgotPasswordScreen() {
  const { sendPasswordReset } = useAuth();
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setError("");
    try { await sendPasswordReset(email); setSent(true); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to send the reset email."); }
    finally { setBusy(false); }
  }
  return <Screen>
    <View style={styles.hero}><AppText variant="label" style={{ color: colors.accentText }}>ACCOUNT RECOVERY</AppText><AppText variant="h1">Reset your password</AppText><AppText muted>We’ll email you a secure link to choose a new password.</AppText></View>
    <View style={styles.form}>
      <Input label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      {sent ? <AppText style={{ color: colors.accentText }}>If an account exists for this address, a reset link has been sent. Open it on this device.</AppText> : null}
      <Button block loading={busy} disabled={!email.trim()} onPress={submit}>Send reset link</Button>
      <Button block variant="tertiary" onPress={() => router.replace("/(auth)/sign-in")}>Back to sign in</Button>
    </View>
  </Screen>;
}
const styles = StyleSheet.create({ hero: { gap: space[3], paddingTop: space[10], paddingBottom: space[6] }, form: { gap: space[4] } });
