import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, ChevronRight } from "lucide-react-native";
import { space, touch } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "../AppText";

/**
 * A tappable row for settings lists and pickers: title, optional
 * description and trailing value, then a chevron (navigates) or a tick
 * (selected option).
 */
export function ListRow({
  title,
  description,
  value,
  icon,
  selected,
  destructive,
  divider = true,
  onPress,
}: {
  title: string;
  description?: string;
  value?: string;
  icon?: ReactNode;
  selected?: boolean;
  destructive?: boolean;
  /** Hairline under the row; turn off for the last row in a group. */
  divider?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const picker = selected !== undefined;
  return (
    <Pressable
      accessibilityRole={picker ? "radio" : "button"}
      accessibilityState={picker ? { checked: selected } : undefined}
      accessibilityLabel={[title, value, description].filter(Boolean).join(", ")}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, pressed && { backgroundColor: colors.surfaceSunken }]}
    >
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={styles.text}>
        <AppText style={destructive ? { color: colors.danger } : undefined}>{title}</AppText>
        {description ? <AppText variant="small" muted>{description}</AppText> : null}
      </View>
      {value ? <AppText variant="small" muted>{value}</AppText> : null}
      {picker ? (selected ? <Check size={20} color={colors.accentText} /> : <View style={styles.spacer} />) : onPress ? <ChevronRight size={20} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: touch + 8, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3] },
  icon: { width: 24, alignItems: "center" },
  text: { flex: 1, gap: 2 },
  spacer: { width: 20 },
});
