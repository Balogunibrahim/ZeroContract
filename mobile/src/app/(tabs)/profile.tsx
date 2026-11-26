import { PageHeader } from "@/components/ui";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function ProfileScreen() {
  return (
    <Screen>
      <PageHeader title="Profile" />
      <BuildingNotice title="Profile is on its way" summary="Your details, appearance, notifications, privacy and account settings." />
    </Screen>
  );
}
