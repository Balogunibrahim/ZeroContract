import { useState } from "react";
import { Link, router } from "expo-router";
import { View, StyleSheet } from "react-native";
import { AppText, Button, Input, Screen, Select } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

type Region = "rest_of_uk" | "scotland" | "skip";
export default function SignUpScreen() {
  const { signUp } = useAuth();
  const { colors } = useTheme();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [region, setRegion] = useState<Region | null>("scotland");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!region) { setError("Choose your tax region to continue."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const needsConfirmation = await signUp(email, password, firstName, region);
      if (needsConfirmation) setMessage("Check your email to confirm your account, then return here to sign in.");
      else router.replace("/(tabs)");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create your account."); }
    finally { setBusy(false); }
  }
  return <Screen>
    <View style={styles.hero}>
      <AppText variant="label" style={{ color: colors.accentText }}>GET STARTED</AppText>
      <AppText variant="display">Make every shift count.</AppText>
      <AppText muted>Create your account to organise work and understand what you earn.</AppText>
    </View>
    <View style={styles.form}>
      <Input label="First name" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoComplete="given-name" />
      <Input label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" hint="Use at least 8 characters." />
      <Select label="Tax region" value={region} onChange={setRegion} options={[{ value: "scotland", label: "Scotland" }, { value: "rest_of_uk", label: "Rest of the UK" }, { value: "skip", label: "I’ll choose later" }]} />
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      {message ? <AppText style={{ color: colors.accentText }}>{message}</AppText> : null}
      <Button block size="lg" loading={busy} disabled={!firstName.trim() || !email.trim() || password.length < 8} onPress={submit}>Create account</Button>
    </View>
    <View style={styles.footer}><AppText muted>Already registered?</AppText><Link href="/(auth)/sign-in" style={{ color: colors.accentText, fontWeight: "600" }}> Sign in</Link></View>
  </Screen>;
}
const styles = StyleSheet.create({ hero: { gap: space[3], paddingTop: space[8], paddingBottom: space[4] }, form: { gap: space[4] }, footer: { flexDirection: "row", justifyContent: "center", paddingTop: space[5] } });
