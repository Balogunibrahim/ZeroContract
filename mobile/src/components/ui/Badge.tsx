import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AlertTriangle, CalendarClock, Check, CircleDashed, Clock, Equal, HelpCircle, Sparkles, type LucideIcon } from "lucide-react-native";
import { control, fonts, fontSize, palette, radius, space, touch } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useOnHero } from "@/theme/onHero";
import { AppText } from "../AppText";

export type BadgeTone = "neutral" | "accent" | "info" | "success" | "danger" | "warning" | "gold" | "outline";

export function Badge({ tone = "neutral", icon, children }: { tone?: BadgeTone; icon?: ReactNode; children: string }) {
  const { colors } = useTheme();
  const hero = useOnHero();
  const look = {
    // Muted text on the sunken surface is only 4.20:1 in light mode (web has
    // the same gap); full text colour keeps it readable and still neutral.
    neutral: { bg: colors.surfaceSunken, fg: colors.text, border: "transparent" },
    accent: { bg: colors.infoBg, fg: colors.info, border: "transparent" },
    info: { bg: colors.infoBg, fg: colors.info, border: "transparent" },
    success: { bg: colors.successBg, fg: colors.success, border: "transparent" },
    danger: { bg: colors.dangerBg, fg: colors.danger, border: "transparent" },
    warning: { bg: colors.warningBg, fg: colors.warning, border: "transparent" },
    gold: { bg: colors.gold, fg: palette.green950, border: "transparent" },
    // On a deep green hero card the grey outline would fall below 3:1.
    outline: hero
      ? { bg: "transparent", fg: colors.onHero, border: colors.onHeroMuted }
      : { bg: "transparent", fg: colors.textMuted, border: colors.borderStrong },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: look.bg, borderColor: look.border }]}>
      {icon}
      <AppText style={[styles.badgeText, { color: look.fg }]}>{children}</AppText>
    </View>
  );
}

// Every status has an icon AND words, so it never relies on colour alone.
const STATUS: Record<string, { tone: BadgeTone; Icon: LucideIcon; text: string }> = {
  upcoming: { tone: "info", Icon: CalendarClock, text: "Upcoming" },
  today: { tone: "accent", Icon: Clock, text: "Today" },
  completed: { tone: "neutral", Icon: Check, text: "Completed" },
  paid: { tone: "success", Icon: Check, text: "Paid" },
  unpaid: { tone: "warning", Icon: Clock, text: "Unpaid" },
  due: { tone: "warning", Icon: CalendarClock, text: "Due today" },
  overdue: { tone: "danger", Icon: AlertTriangle, text: "Overdue" },
  estimated: { tone: "outline", Icon: CircleDashed, text: "Estimate" },
  matched: { tone: "success", Icon: Equal, text: "Matched" },
  partial: { tone: "warning", Icon: CircleDashed, text: "Partially matched" },
  difference: { tone: "danger", Icon: AlertTriangle, text: "Difference found" },
  unverifiable: { tone: "neutral", Icon: HelpCircle, text: "Cannot verify" },
  plus: { tone: "gold", Icon: Sparkles, text: "Zero+" },
};

export type Status = keyof typeof STATUS;

/** Status chip for shifts, pay, payslip results and Zero+. */
export function StatusChip({ status, children }: { status: Status; children?: string }) {
  const { colors } = useTheme();
  const s = STATUS[status] ?? STATUS.completed!;
  const fg = { neutral: colors.text, accent: colors.info, info: colors.info, success: colors.success, danger: colors.danger, warning: colors.warning, gold: palette.green950, outline: colors.textMuted }[s.tone];
  return <Badge tone={s.tone} icon={<s.Icon size={13} strokeWidth={2.4} color={fg} />}>{children ?? s.text}</Badge>;
}

/**
 * One tap choice (filters, periods, quick picks). Selected state is
 * announced, not colour alone. Inside a ChipGroup each chip is a radio
 * button, so screen readers hear "1 of 4" and which one is chosen.
 */
export function Chip({ selected = false, onPress, children, radio = false }: { selected?: boolean; onPress?: () => void; children: string; radio?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={radio ? "radio" : "button"}
      accessibilityState={radio ? { checked: selected } : { selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? { backgroundColor: colors.accent, borderColor: colors.accent }
          : { backgroundColor: colors.surface, borderColor: pressed ? colors.textMuted : colors.borderStrong },
      ]}
    >
      <AppText style={[styles.chipText, { color: selected ? colors.onAccent : colors.text, fontFamily: selected ? fonts.bodySemibold : fonts.bodyMedium }]}>
        {children}
      </AppText>
    </Pressable>
  );
}

/** A row of chips where exactly one is chosen (view, filter, period). */
export function ChipGroup<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {options.map((o) => (
        <Chip key={o.id} radio selected={value === o.id} onPress={() => onChange(o.id)}>{o.label}</Chip>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1],
    minHeight: control.badge,
    paddingVertical: 2,
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  badgeText: { fontFamily: fonts.bodySemibold, fontSize: fontSize.micro, lineHeight: fontSize.micro * 1.2 },
  chip: { minHeight: touch, paddingHorizontal: space[4], borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
  chipText: { fontSize: fontSize.small, lineHeight: fontSize.small * 1.3 },
});
