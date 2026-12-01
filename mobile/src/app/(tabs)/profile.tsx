// Profile (web src/tabs/ProfileTab.jsx): who you are, preferences and tax
// details, Zero+ status, privacy, and the account actions.
//
// Zero+ is status only in the app (decision D2): no price, purchase or
// upgrade link. The status shown comes from settings the server controls
// (Stripe webhook); the app never writes it and never treats it as proof of
// payment.
//
// Sign out everywhere and delete account live on Account and data
// (app/(tabs)/account.tsx), away from the everyday Sign out.
//
// Not in the app yet: workplaces and home address (need postcode lookup),
// employer tax settings, shift reminders (Phase 6, with approval), and the
// pay rate and overtime editors.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronRight, FileText, Landmark, Settings, ShieldAlert, Sparkles, UserRound } from "lucide-react-native";
import { AppText, Badge, Card, ListRow, PageHeader, Screen, SectionHeader } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { useUserData } from "@/data/DataProvider";
import { SignOutCard } from "@/features/profile/AccountActions";
import { DetailsEditor, initialPrefs, PrefsEditor, TaxEditor } from "@/features/profile/ProfileEditors";
import { fonts, palette, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const REGION: Record<string, string> = { rest_of_uk: "England, Wales or NI", scotland: "Scotland", skip: "Tax region not given" };
const THEME: Record<string, string> = { system: "System theme", light: "Light theme", dark: "Dark theme" };

export default function ProfileScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { profile, saveProfile } = useUserData();
  const [editor, setEditor] = useState<null | "details" | "prefs" | "tax">(null);

  const email = session?.user?.email || "";
  const firstName = String(profile?.first_name ?? "");
  const lastName = String(profile?.last_name ?? "");
  const displayName = `${firstName} ${lastName}`.trim() || "Your account";
  const initial = (firstName || email || "?").charAt(0).toUpperCase();
  const isPlus = !!profile?.settings?.zeroPlus;
  const prefs = initialPrefs(profile);
  const prefsSummary = [prefs.currency, prefs.weekStart === "Sun" ? "Week starts Sunday" : "Week starts Monday", THEME[prefs.theme]].join(" · ");
  const taxSummary = [REGION[prefs.taxRegion], prefs.taxCode || null, prefs.studentLoan !== "none" ? "Student loan" : null].filter(Boolean).join(" · ");

  return (
    <Screen>
      <PageHeader eyebrow="Account" title="Settings" />

      <Card onPress={() => setEditor("details")} accessibilityLabel={`${displayName}, ${email}. Edit profile`}>
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: palette.brand }]}>
            <AppText style={styles.initial}>{initial}</AppText>
          </View>
          <View style={styles.flex}>
            <AppText variant="h2" numberOfLines={1}>{displayName}</AppText>
            <AppText variant="small" muted numberOfLines={1}>{email}</AppText>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </View>
      </Card>

      <View style={styles.section}>
        <SectionHeader eyebrow="Account" />
        <Card padding="flush">
          <ListRow icon={<UserRound size={20} color={colors.accentText} />} title="Your details" description={String(profile?.profession || "Name and profession")} onPress={() => setEditor("details")} />
          <ListRow icon={<Settings size={20} color={colors.accentText} />} title="Preferences" description={prefsSummary} onPress={() => setEditor("prefs")} />
          <ListRow icon={<Landmark size={20} color={colors.accentText} />} title="Tax details" description={taxSummary} onPress={() => setEditor("tax")} divider={false} />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader eyebrow="Subscription" />
        <Card>
          <View style={styles.identity}>
            <Sparkles size={22} color={isPlus ? colors.gold : colors.textMuted} />
            <View style={styles.flex}>
              <AppText style={styles.strong}>{isPlus ? "Zero+ is active" : "Zero+ isn't active on this account"}</AppText>
              <AppText variant="small" muted>{isPlus ? "Manage your subscription on the Zero Contract website." : "Free plan."}</AppText>
            </View>
            {isPlus ? <Badge tone="gold">Zero+</Badge> : null}
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader eyebrow="Privacy and data" />
        <Card padding="flush">
          <ListRow icon={<FileText size={20} color={colors.accentText} />} title="Privacy Policy" onPress={() => router.push("/privacy")} />
          <ListRow icon={<ShieldAlert size={20} color={colors.accentText} />} title="Account and data" description="Sign out everywhere, delete account" onPress={() => router.navigate("/account")} divider={false} />
        </Card>
      </View>

      <SignOutCard onSignOut={signOut} />

      {editor === "details" ? <DetailsEditor profile={profile} onSave={saveProfile} onClose={() => setEditor(null)} /> : null}
      {editor === "prefs" ? <PrefsEditor profile={profile} onSave={saveProfile} onClose={() => setEditor(null)} /> : null}
      {editor === "tax" ? <TaxEditor profile={profile} onSave={saveProfile} onClose={() => setEditor(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  identity: { flexDirection: "row", alignItems: "center", gap: space[4] },
  avatar: { width: 56, height: 56, borderRadius: radius.card, alignItems: "center", justifyContent: "center" },
  initial: { fontFamily: fonts.displayBold, fontSize: 24, color: palette.white },
  flex: { flex: 1 },
  strong: { fontFamily: fonts.bodySemibold },
});
