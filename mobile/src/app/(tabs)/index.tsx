import { PageHeader } from "@/components/ui";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function HomeScreen() {
  return (
    <Screen>
      <PageHeader title="Home" />
      <BuildingNotice title="Home is on its way" summary="Your earnings so far, your next shift and Zero's insight, from the same data as the web app." />
    </Screen>
  );
}
