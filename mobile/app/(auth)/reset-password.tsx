import { useState } from "react";
import { router } from "expo-router";
import { View, StyleSheet } from "react-native";
import { AppText, Button, Input, Screen } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

export default function ResetPasswordScreen() {
  const { updatePassword } = useAuth();
  const { colors } = useTheme();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (password.length < 8 || password !== confirm) { setError("Enter matching passwords with at least 8 characters."); return; }
    setBusy(true); setError("");
    try { await updatePassword(password); router.replace("/(tabs)"); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update your password."); }
    finally { setBusy(false); }
  }
  return <Screen>
    <View style={styles.hero}><AppText variant="label" style={{ color: colors.accentText }}>SECURE YOUR ACCOUNT</AppText><AppText variant="h1">Choose a new password</AppText></View>
    <View style={styles.form}>
      <Input label="New password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
      <Input label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      <Button block loading={busy} onPress={submit}>Save new password</Button>
    </View>
  </Screen>;
}
const styles = StyleSheet.create({ hero: { gap: space[3], paddingTop: space[10], paddingBottom: space[6] }, form: { gap: space[4] } });
