import { AppText } from "@/components/AppText";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function ZeroScreen() {
  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">Zero</AppText>
      <BuildingNotice title="Zero is on its way" summary="Ask Zero about your shifts, pay and tax, with the same limits and Zero+ access as the web app." />
    </Screen>
  );
}
