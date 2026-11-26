import { PageHeader } from "@/components/ui";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function WorkScreen() {
  return (
    <Screen>
      <PageHeader title="Work" />
      <BuildingNotice title="Work is on its way" summary="Your planner and calendar, adding and editing shifts, timesheets and travel costs." />
    </Screen>
  );
}
