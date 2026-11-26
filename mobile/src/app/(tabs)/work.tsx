import { AppText } from "@/components/AppText";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function WorkScreen() {
  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">Work</AppText>
      <BuildingNotice title="Work is on its way" summary="Your planner and calendar, adding and editing shifts, timesheets and travel costs." />
    </Screen>
  );
}
