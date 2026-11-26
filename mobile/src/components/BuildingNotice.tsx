import { StyleSheet, View } from "react-native";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "./AppText";

/**
 * Foundation only: marks a destination whose native screen is not built
 * yet. It shows no figures, so nothing on it can be mistaken for real data.
 * Every use is replaced in Phase 5.
 */
export function BuildingNotice({ title, summary }: { title: string; summary: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="summary">
      <AppText variant="label" style={{ color: colors.goldText }}>In development</AppText>
      <AppText variant="h2">{title}</AppText>
      <AppText muted>{summary}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, padding: space[5], gap: space[2] },
});
