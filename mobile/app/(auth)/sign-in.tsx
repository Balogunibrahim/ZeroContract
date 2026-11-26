import { useState } from "react";
import { Link, router } from "expo-router";
import { View, StyleSheet } from "react-native";
import { AppText, Button, Input, Screen } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

export default function SignInScreen() {
  const { signIn } = useAuth();
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setError("");
    try { await signIn(email, password); router.replace("/(tabs)"); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }
  return <Screen>
    <View style={styles.hero}>
      <AppText variant="label" style={{ color: colors.accentText }}>ZERO CONTRACT</AppText>
      <AppText variant="display">Welcome back.</AppText>
      <AppText muted>Sign in to keep your shifts, pay and plans in one place.</AppText>
    </View>
    <View style={styles.form}>
      <Input label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
      <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" />
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      <Button block size="lg" loading={busy} disabled={!email.trim() || !password} onPress={submit}>Sign in</Button>
      <Button block variant="tertiary" onPress={() => router.push("/(auth)/forgot-password")}>Forgot password?</Button>
    </View>
    <View style={styles.footer}><AppText muted>New to Zero Contract?</AppText><Link href="/(auth)/sign-up" style={{ color: colors.accentText, fontWeight: "600" }}> Create an account</Link></View>
  </Screen>;
}
const styles = StyleSheet.create({ hero: { gap: space[3], paddingTop: space[10], paddingBottom: space[6] }, form: { gap: space[4] }, footer: { flexDirection: "row", justifyContent: "center", paddingTop: space[6] } });
