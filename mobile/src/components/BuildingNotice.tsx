import { Badge, Card } from "@/components/ui";
import { AppText } from "./AppText";
import { space } from "@/theme/tokens";
import { View } from "react-native";

/**
 * Foundation only: marks a destination whose native screen is not built
 * yet. It shows no figures, so nothing on it can be mistaken for real data.
 * Every use is replaced in Phase 5.
 */
export function BuildingNotice({ title, summary }: { title: string; summary: string }) {
  return (
    <Card>
      <View style={{ gap: space[2] }} accessibilityRole="summary">
        <Badge tone="warning">In development</Badge>
        <AppText variant="h2">{title}</AppText>
        <AppText muted>{summary}</AppText>
      </View>
    </Card>
  );
}
