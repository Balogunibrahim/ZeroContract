import { AppText } from "@/components/AppText";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function HomeScreen() {
  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">Home</AppText>
      <BuildingNotice title="Home is on its way" summary="Your earnings so far, your next shift and Zero's insight, from the same data as the web app." />
    </Screen>
  );
}
