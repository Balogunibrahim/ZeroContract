import { AppText } from "@/components/AppText";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function ProfileScreen() {
  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">Profile</AppText>
      <BuildingNotice title="Profile is on its way" summary="Your details, appearance, notifications, privacy and account settings." />
    </Screen>
  );
}
