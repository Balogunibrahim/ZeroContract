// Sign out, sign out everywhere and delete account (web ProfileTab and
// components/DeleteAccount.jsx). Deleting happens on the server
// (delete-account Edge Function); the app only asks, after two steps and a
// typed confirmation.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, Card, Input, Modal } from "@/components/ui";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export const CONFIRM_WORD = "DELETE";

export function AccountActions({
  isPlus,
  onSignOut,
  onSignOutEverywhere,
  onDeleteAccount,
}: {
  isPlus: boolean;
  onSignOut: () => Promise<void>;
  onSignOutEverywhere: () => Promise<string | null>;
  onDeleteAccount: () => Promise<string | null>;
}) {
  const { colors } = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  const [everywhere, setEverywhere] = useState(false);
  const [everywhereBusy, setEverywhereBusy] = useState(false);
  const [everywhereErr, setEverywhereErr] = useState("");
  const [step, setStep] = useState<null | "explain" | "confirm">(null);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState("");
  const ready = typed.trim().toUpperCase() === CONFIRM_WORD;

  const signOut = async () => {
    setSigningOut(true);
    await onSignOut(); // the local session is always removed, even offline
    setSigningOut(false);
  };
  const signOutEverywhere = async () => {
    setEverywhereErr("");
    setEverywhereBusy(true);
    const err = await onSignOutEverywhere();
    setEverywhereBusy(false);
    if (err) setEverywhereErr(err);
  };
  const confirmDelete = async () => {
    if (!ready || deleting) return;
    setDeleteErr("");
    setDeleting(true);
    const err = await onDeleteAccount();
    setDeleting(false);
    if (err) setDeleteErr(err);
  };
  const closeDelete = () => {
    if (!deleting) setStep(null);
  };

  return (
    <View style={styles.stack}>
      <Card onPress={signOut} accessibilityLabel="Sign out of this device">
        <View style={styles.center}>
          <AppText style={[styles.title, { color: colors.danger }]}>{signingOut ? "Signing out…" : "Sign out"}</AppText>
          <AppText variant="small" muted>Sign out of this device</AppText>
        </View>
      </Card>
      <Button variant="tertiary" onPress={() => { setEverywhereErr(""); setEverywhere(true); }}>Sign out everywhere</Button>
      <Button variant="tertiary" onPress={() => { setDeleteErr(""); setTyped(""); setStep("explain"); }}>Delete account</Button>

      <Modal
        open={everywhere}
        onClose={() => !everywhereBusy && setEverywhere(false)}
        title="Sign out everywhere?"
        description="This signs you out on this device and on every other phone, tablet or computer where you use Zero Contract. Other devices lose access as soon as their current sign in expires, usually within the hour. You'll need to sign in again on each device."
        footer={
          <View style={styles.footer}>
            {everywhereErr ? <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>{everywhereErr}</AppText> : null}
            <Button block size="lg" variant="danger" loading={everywhereBusy} onPress={signOutEverywhere}>Sign out everywhere</Button>
            <Button block variant="tertiary" disabled={everywhereBusy} onPress={() => setEverywhere(false)}>Cancel</Button>
          </View>
        }
      />

      <Modal
        open={step === "explain"}
        onClose={closeDelete}
        title="Delete your account?"
        description="This permanently deletes your Zero Contract account. It can't be undone."
        footer={
          <View style={styles.footer}>
            <Button block size="lg" variant="danger" onPress={() => setStep("confirm")}>Continue</Button>
            <Button block variant="tertiary" onPress={closeDelete}>Cancel</Button>
          </View>
        }
      >
        <View style={styles.list}>
          <AppText variant="small" muted>{"We'll delete:"}</AppText>
          {[
            "Your profile, settings, employers and tax settings",
            "Every shift, with its pay, travel and timesheet details",
            "Your reminders and notification settings on every device",
            "Your Zero+ status and Zero usage",
          ].map((t) => (
            <AppText key={t} variant="small">{`•  ${t}`}</AppText>
          ))}
          {isPlus ? (
            <View style={[styles.warning, { backgroundColor: colors.warningBg }]}>
              <AppText variant="small" style={styles.title}>Your Zero+ subscription will be cancelled straight away.</AppText>
              <AppText variant="small">{"You won't be charged again. Time left in the current month isn't refunded."}</AppText>
            </View>
          ) : null}
          <AppText variant="small" muted>{"Download any timesheets you need first. Payslips are never stored, so there's nothing to delete there."}</AppText>
        </View>
      </Modal>

      <Modal
        open={step === "confirm"}
        onClose={closeDelete}
        title="Final confirmation"
        description={`Type ${CONFIRM_WORD} to permanently delete your account and all of its data.`}
        footer={
          <View style={styles.footer}>
            {deleteErr ? <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>{deleteErr}</AppText> : null}
            <Button block size="lg" variant="danger" loading={deleting} disabled={!ready} onPress={confirmDelete}>Delete account permanently</Button>
            <Button block variant="tertiary" disabled={deleting} onPress={closeDelete}>Cancel</Button>
          </View>
        }
      >
        <Input
          label={`Type ${CONFIRM_WORD} to confirm`}
          value={typed}
          onChangeText={setTyped}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!deleting}
          onSubmitEditing={confirmDelete}
        />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[2] },
  center: { alignItems: "center", gap: 2 },
  title: { fontFamily: fonts.displayBold },
  footer: { gap: space[2] },
  list: { gap: space[2] },
  warning: { padding: space[3], borderRadius: 12, gap: space[1] },
});
