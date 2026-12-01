// One shift in the Work list or week view (web components/work/ShiftRow.jsx).
// Status is a chip with an icon and words plus a coloured edge, so it never
// depends on colour alone. Tapping the row opens the details.
import { Pressable, StyleSheet, View } from "react-native";
import { MoonStar } from "lucide-react-native";
import { AppText, Button, MoneyDisplay, StatusChip, type Status } from "@/components/ui";
import { formatHours, formatShortDate, isOvernight, shiftStatus } from "@/shared";
import type { Shift } from "@/data/DataProvider";
import { fonts, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const utc = (iso: string) => new Date(`${iso}T12:00:00Z`);
const part = (iso: string, o: Intl.DateTimeFormatOptions) => utc(iso).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });

function payHint(shift: Shift, status: string): string | null {
  const payday = shift.payday as string | null | undefined;
  if (!payday || status === "paid") return null;
  if (status === "overdue") return `Pay was due ${formatShortDate(payday)}`;
  return `Pays ${formatShortDate(payday)}`;
}

export function ShiftRow({
  shift,
  today,
  showDate = true,
  onOpen,
  onTogglePaid,
  busy = false,
}: {
  shift: Shift;
  today: string;
  showDate?: boolean;
  onOpen: (s: Shift) => void;
  onTogglePaid: (s: Shift) => void;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  const status = shiftStatus(shift, today) as Status;
  const completed = shift.date < today;
  const times = shift.start && shift.end ? `${shift.start}–${shift.end}` : "Times not set";
  const hint = payHint(shift, status);
  const edge = { paid: colors.success, today: colors.accent, upcoming: colors.info, overdue: colors.danger, unpaid: colors.warning }[status as string] ?? colors.border;
  const notes = typeof shift.notes === "string" ? shift.notes : "";

  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: edge }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${formatShortDate(shift.date)}, ${shift.employer || "no employer"}, ${times}. View details`}
        onPress={() => onOpen(shift)}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.85 }]}
      >
        {showDate ? (
          <View style={styles.date} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppText variant="micro" muted>{part(shift.date, { weekday: "short" })}</AppText>
            <AppText variant="h3">{part(shift.date, { day: "numeric" })}</AppText>
            <AppText variant="micro" muted>{part(shift.date, { month: "short" })}</AppText>
          </View>
        ) : null}
        <View style={styles.body}>
          <AppText style={styles.title} numberOfLines={1}>{shift.employer || "No employer"}</AppText>
          <View style={styles.meta}>
            <AppText variant="small" muted>{`${times}${shift.hours > 0 ? ` · ${formatHours(shift.hours)}` : ""}`}</AppText>
            {isOvernight(shift) ? (
              <View style={styles.meta}>
                <MoonStar size={12} color={colors.textMuted} />
                <AppText variant="small" muted>next day</AppText>
              </View>
            ) : null}
          </View>
          <View style={styles.meta}>
            <StatusChip status={status} />
            {hint ? <AppText variant="micro" muted>{hint}</AppText> : null}
          </View>
          {notes ? <AppText variant="small" muted numberOfLines={1}>{notes}</AppText> : null}
        </View>
        <View style={styles.amount}>
          <MoneyDisplay amount={shift.earnings} size="sm" />
          <AppText variant="micro" muted>{status === "paid" ? "paid" : "est. gross"}</AppText>
        </View>
      </Pressable>
      {completed ? (
        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          <Button size="sm" variant={shift.paid ? "tertiary" : "secondary"} loading={busy} onPress={() => onTogglePaid(shift)}>
            {shift.paid ? "Mark unpaid" : "Mark paid"}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderLeftWidth: 4, borderRadius: radius.md, overflow: "hidden" },
  main: { flexDirection: "row", gap: space[3], padding: space[3], alignItems: "flex-start" },
  date: { width: 40, alignItems: "center" },
  body: { flex: 1, gap: space[1] },
  title: { fontFamily: fonts.bodySemibold },
  meta: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  amount: { alignItems: "flex-end", gap: 2 },
  actions: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space[3], paddingVertical: space[2], borderTopWidth: 1 },
});
