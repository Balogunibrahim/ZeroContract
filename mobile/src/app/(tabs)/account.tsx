// Account and data: sign out everywhere and delete account, away from the
// everyday Sign out on Profile. Reached from Profile; not a tab.
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { Button, PageHeader, Screen } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";
import { deleteMyAccount, signOutEverywhere } from "@/auth/authApi";
import { useUserData } from "@/data/DataProvider";
import { ManageAccount } from "@/features/profile/AccountActions";
import { useTheme } from "@/theme/ThemeProvider";

export default function AccountScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { supabase } = useAuth();
  const { profile } = useUserData();
  return (
    <Screen>
      <Button variant="tertiary" size="sm" iconLeft={<ChevronLeft size={18} color={colors.accentText} />} onPress={() => router.navigate("/profile")} style={{ alignSelf: "flex-start" }}>
        Settings
      </Button>
      <PageHeader eyebrow="Settings" title="Account and data" />
      <ManageAccount
        isPlus={!!profile?.settings?.zeroPlus}
        onSignOutEverywhere={() => signOutEverywhere(supabase)}
        onDeleteAccount={() => deleteMyAccount(supabase)}
      />
    </Screen>
  );
}
