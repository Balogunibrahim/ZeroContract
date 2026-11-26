import { PageHeader } from "@/components/ui";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function ZeroScreen() {
  return (
    <Screen>
      <PageHeader title="Zero" />
      <BuildingNotice title="Zero is on its way" summary="Ask Zero about your shifts, pay and tax, with the same limits and Zero+ access as the web app." />
    </Screen>
  );
}
