import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { AppText, Button, Input, PasswordInput, Select, type TextInputHandle } from "@/components/ui";
import { AuthLayout, FormMessage } from "@/components/auth/AuthLayout";
import { useAuth } from "@/auth/AuthProvider";
import { signUp, type TaxRegion } from "@/auth/authApi";
import { MIN_PASSWORD, signupErrorMessage, validateSignup } from "@/shared";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useAnnounce } from "@/theme/announce";

type Errors = Partial<Record<"firstName" | "email" | "password" | "confirm" | "consent", string>>;

// Same fields, rules, order, defaults and wording as the web sign up.
const REGIONS = [
  { value: "rest_of_uk" as const, label: "England, Wales & NI" },
  { value: "scotland" as const, label: "Scotland" },
  { value: "skip" as const, label: "Rather not say" },
];

export default function SignUpScreen() {
  const router = useRouter();
  const { supabase } = useAuth();
  const { colors } = useTheme();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [taxRegion, setTaxRegion] = useState<TaxRegion>("rest_of_uk");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const inFlight = useRef(false);
  // Several fields can fail at once; iOS would only speak the last one, so
  // say them together (after the fields' own announcements, so it wins).
  useAnnounce(summary);
  const emailRef = useRef<TextInputHandle>(null);
  const passwordRef = useRef<TextInputHandle>(null);
  const confirmRef = useRef<TextInputHandle>(null);

  const edit = <T,>(key: keyof Errors, set: (v: T) => void) => (v: T) => {
    set(v);
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  async function submit() {
    if (inFlight.current) return;
    setError("");
    const found: Errors = validateSignup({ firstName, email, password, confirm, consent });
    setErrors(found);
    const messages = Object.values(found).filter(Boolean);
    setSummary(messages.length > 1 ? `${messages.length} things to fix. ${messages.join(" ")}` : "");
    if (messages.length) return;
    inFlight.current = true;
    setBusy(true);
    let result;
    try {
      result = await signUp(supabase, email, password, { firstName, taxRegion });
    } catch (e) {
      result = { data: null, error: e as Error };
    }
    inFlight.current = false;
    setBusy(false);
    // Never show the raw error: a 5xx from Supabase Auth arrives as "{}".
    if (result.error || !result.data) {
      setError(signupErrorMessage(result.error));
      return;
    }
    // With email confirmation on (production), there is no session yet.
    // Without it, the session opens the app via the root layout.
    if (result.data.needsConfirmation) router.replace({ pathname: "/check-email", params: { email: email.trim() } });
  }

  const pwHint = password.length >= MIN_PASSWORD ? "✓ At least 8 characters" : "At least 8 characters";
  const confirmHint = confirm && confirm === password ? "✓ Passwords match" : undefined;

  return (
    <AuthLayout title="Create account" subtitle="Start tracking in two minutes">
      <Input
        label="First name"
        value={firstName}
        onChangeText={edit("firstName", setFirstName)}
        error={errors.firstName}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <Input
        inputRef={emailRef}
        label="Email"
        value={email}
        onChangeText={edit("email", setEmail)}
        error={errors.email}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordInput
        inputRef={passwordRef}
        label="Password"
        value={password}
        onChangeText={edit("password", setPassword)}
        error={errors.password}
        hint={pwHint}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <PasswordInput
        inputRef={confirmRef}
        label="Confirm password"
        value={confirm}
        onChangeText={edit("confirm", setConfirm)}
        error={errors.confirm}
        hint={confirmHint}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
      />
      <Select
        label="Tax region"
        value={taxRegion}
        onChange={setTaxRegion}
        options={REGIONS}
        hint="Used for your tax estimates. You can change it later in Profile."
      />
      <View style={styles.consentBlock}>
        <View style={styles.consentRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            accessibilityLabel="I've read and accept the Privacy Policy"
            accessibilityHint={errors.consent}
            onPress={() => edit("consent", setConsent)(!consent)}
            hitSlop={10}
            style={[
              styles.checkbox,
              { borderColor: errors.consent ? colors.danger : consent ? colors.accent : colors.borderStrong, backgroundColor: consent ? colors.accent : colors.surface },
            ]}
          >
            {consent ? <Check size={16} color={colors.onAccent} strokeWidth={3} /> : null}
          </Pressable>
          <View style={styles.consentText}>
            <AppText variant="small">I&apos;ve read and accept the</AppText>
            <Button variant="tertiary" size="sm" onPress={() => router.push("/privacy")} style={styles.policyLink}>Privacy Policy</Button>
          </View>
        </View>
        {errors.consent ? <AppText variant="micro" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{errors.consent}</AppText> : null}
      </View>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Button block size="lg" raised loading={busy} onPress={submit}>{busy ? "Creating account…" : "Create account"}</Button>
      <AppText variant="small" muted style={styles.center}>We&apos;ll email you a link to confirm your address before you can log in.</AppText>
      <View style={styles.footer}>
        <AppText muted>Already have an account?</AppText>
        <Button variant="tertiary" onPress={() => router.replace("/sign-in")}>Log in</Button>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  consentBlock: { gap: space[1] },
  consentRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  checkbox: { width: 28, height: 28, borderWidth: 1.5, borderRadius: radius.xs, alignItems: "center", justifyContent: "center" },
  consentText: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  policyLink: { paddingHorizontal: space[1] },
  center: { textAlign: "center" },
  footer: { alignItems: "center", gap: space[1], paddingTop: space[2] },
});
