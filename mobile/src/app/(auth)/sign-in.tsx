import { useRef, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { AppText, Button, Input, PasswordInput, type TextInputHandle } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { signIn } from "@/auth/authApi";
import { signInMessage } from "@/auth/messages";
import { space } from "@/theme/tokens";

export default function SignInScreen() {
  const router = useRouter();
  const { supabase } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInputHandle>(null);

  async function submit() {
    if (busy) return;
    setError("");
    setBusy(true);
    let result;
    try {
      result = await signIn(supabase, email, password);
    } catch (e) {
      result = { data: null, error: e as Error };
    }
    setBusy(false);
    // On success the session changes and the root layout opens the app.
    if (result.error) setError(signInMessage(result.error));
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to see your earnings">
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
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
      />
      <PasswordInput
        inputRef={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button variant="tertiary" onPress={() => router.push("/forgot-password")}>Forgot password?</Button>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Button block size="lg" raised loading={busy} disabled={!email.trim() || !password} onPress={submit}>
        {busy ? "Logging in…" : "Log in"}
      </Button>
      <View style={{ alignItems: "center", gap: space[1], paddingTop: space[4] }}>
        <AppText muted>New here?</AppText>
        <Button variant="tertiary" onPress={() => router.push("/sign-up")}>Create an account</Button>
        <Button variant="tertiary" onPress={() => router.push("/privacy")}>Privacy Policy</Button>
      </View>
    </AuthLayout>
  );
}
