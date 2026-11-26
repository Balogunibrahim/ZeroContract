import { AppText } from "@/components/AppText";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Screen } from "@/components/Screen";

export default function MoneyScreen() {
  return (
    <Screen>
      <AppText variant="h1" accessibilityRole="header">Money</AppText>
      <BuildingNotice title="Money is on its way" summary="Your ledger, tax and take home estimates, employer tax settings and the payslip checker." />
    </Screen>
  );
}
