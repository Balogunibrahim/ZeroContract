import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { OnHeroContext, useOnHero } from "@/theme/onHero";
import { AppText } from "../AppText";

export type CardVariant = "default" | "tint" | "hero" | "plain";

type CardProps = {
  variant?: CardVariant;
  padding?: "default" | "compact" | "flush";
  /** Makes the whole card one button. Give it an accessibilityLabel. */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** Surface for grouped content. Use selectively: not everything is a card. */
export function Card({ variant = "default", padding = "default", onPress, accessibilityLabel, style, children }: CardProps) {
  const { colors } = useTheme();
  const surface = {
    default: { backgroundColor: colors.surface, borderColor: colors.border },
    tint: { backgroundColor: colors.surfaceTint, borderColor: colors.accentSoft },
    hero: { backgroundColor: colors.hero, borderColor: "transparent" },
    plain: { backgroundColor: "transparent", borderColor: "transparent" },
  }[variant];
  const pad =
    variant === "plain" || padding === "flush" ? 0 : padding === "compact" ? space[4] : variant === "hero" ? space[6] : space[5];
  const base = [styles.card, surface, { padding: pad }, padding === "flush" && styles.flush, style];
  const body = <OnHeroContext.Provider value={variant === "hero"}>{children}</OnHeroContext.Provider>;

  if (!onPress) return <View style={base}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [...base, pressed && { borderColor: colors.borderStrong, opacity: 0.96 }]}
    >
      {body}
    </Pressable>
  );
}

/** One headline figure with its label, e.g. THIS WEEK / £312.40 / 24.5h. */
export function StatCard({
  label,
  value,
  caption,
  badge,
  variant = "default",
  onPress,
}: {
  label: string;
  value: ReactNode;
  caption?: string;
  badge?: ReactNode;
  variant?: CardVariant;
  onPress?: () => void;
}) {
  return (
    <Card variant={variant} onPress={onPress} accessibilityLabel={onPress ? label : undefined}>
      <View style={styles.stat}>
        <Eyebrow onHero={variant === "hero"}>{label}</Eyebrow>
        <View style={styles.statValue}>
          {value}
          {badge}
        </View>
        {caption ? <Caption onHero={variant === "hero"}>{caption}</Caption> : null}
      </View>
    </Card>
  );
}

/** Small uppercase label above a heading or figure (web .zc-eyebrow). */
export function Eyebrow({ children, onHero }: { children: string; onHero?: boolean }) {
  const { colors } = useTheme();
  const hero = useOnHero() || onHero;
  return <AppText variant="label" style={{ color: hero ? colors.onHeroMuted : colors.textMuted }}>{children}</AppText>;
}

function Caption({ children, onHero }: { children: string; onHero?: boolean }) {
  const { colors } = useTheme();
  return <AppText variant="micro" style={{ color: onHero ? colors.onHeroMuted : colors.textMuted }}>{children}</AppText>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, minWidth: 0 },
  flush: { overflow: "hidden" },
  stat: { gap: space[1] },
  statValue: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: space[2] },
});
