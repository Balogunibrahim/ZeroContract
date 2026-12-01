// Month calendar for Work (web src/tabs/CalendarView.jsx). Each day shows
// what it earns; paydays are marked; tapping a day lists its shifts below.
// Totals come from the shared work helpers.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { AppText, Button, IconButton, Metric, MetricRow } from "@/components/ui";
import { formatAmount, formatHours, formatLongDate, formatWholeAmount, totalsFor } from "@/shared";
import type { Shift } from "@/data/DataProvider";
import { ShiftRow } from "./ShiftRow";
import { fonts, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LETTERS_MON = ["M", "T", "W", "T", "F", "S", "S"];
const LETTERS_SUN = ["S", "M", "T", "W", "T", "F", "S"];
const NAMES_MON = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NAMES_SUN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number) => String(n).padStart(2, "0");

type Cell = { day: number; date: string; inMonth: boolean };

/** Whole weeks covering the month, with greyed days from either side. */
export function monthGrid(year: number, month: number, weekStart: "Mon" | "Sun"): Cell[] {
  const first = new Date(year, month, 1);
  const lead = weekStart === "Sun" ? first.getDay() : (first.getDay() + 6) % 7;
  const cells: Cell[] = [];
  for (let i = lead; i > 0; i--) {
    const d = new Date(year, month, 1 - i);
    cells.push({ day: d.getDate(), date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, inMonth: false });
  }
  const days = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= days; d++) cells.push({ day: d, date: `${year}-${pad(month + 1)}-${pad(d)}`, inMonth: true });
  for (let n = 1; cells.length % 7 !== 0; n++) {
    const d = new Date(year, month + 1, n);
    cells.push({ day: n, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, inMonth: false });
  }
  return cells;
}

export function CalendarView({
  shifts,
  today,
  weekStart,
  busyId,
  onOpen,
  onTogglePaid,
  onAdd,
}: {
  shifts: Shift[];
  today: string;
  weekStart: "Mon" | "Sun";
  busyId: string | null;
  onOpen: (s: Shift) => void;
  onTogglePaid: (s: Shift) => void;
  /** Add a shift on the chosen day. */
  onAdd: (date: string) => void;
}) {
  const { colors } = useTheme();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [selected, setSelected] = useState(today);
  const isCurrent = year === Number(today.slice(0, 4)) && month === Number(today.slice(5, 7)) - 1;

  const { byDate, paydays } = useMemo(() => {
    const map: Record<string, Shift[]> = {};
    const pays = new Set<string>();
    for (const s of shifts) {
      (map[s.date] ??= []).push(s);
      if (typeof s.payday === "string" && s.payday) pays.add(s.payday);
    }
    return { byDate: map, paydays: pays };
  }, [shifts]);

  const cells = useMemo(() => monthGrid(year, month, weekStart), [year, month, weekStart]);
  const monthKey = `${year}-${pad(month + 1)}`;
  const inMonth = useMemo(() => shifts.filter((s) => s.date.startsWith(monthKey)), [shifts, monthKey]);
  const totals = totalsFor(inMonth) as { count: number; hours: number; gross: number };
  const dayShifts = byDate[selected] ?? [];
  const letters = weekStart === "Sun" ? LETTERS_SUN : LETTERS_MON;
  const names = weekStart === "Sun" ? NAMES_SUN : NAMES_MON;

  const move = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };
  const reset = () => {
    setYear(Number(today.slice(0, 4)));
    setMonth(Number(today.slice(5, 7)) - 1);
    setSelected(today);
  };

  return (
    <View style={styles.stack}>
      <View style={styles.nav}>
        <IconButton label="Previous month" onPress={() => move(-1)}>
          <ChevronLeft size={20} color={colors.text} />
        </IconButton>
        <View style={styles.navTitle}>
          <AppText variant="h3" accessibilityLiveRegion="polite">{`${MONTHS[month]} ${year}`}</AppText>
          {isCurrent ? <AppText variant="small" muted>This month</AppText> : <Button variant="tertiary" size="sm" onPress={reset}>Back to this month</Button>}
        </View>
        <IconButton label="Next month" onPress={() => move(1)}>
          <ChevronRight size={20} color={colors.text} />
        </IconButton>
      </View>

      <MetricRow>
        <Metric label={totals.count === 1 ? "shift" : "shifts"} value={String(totals.count)} />
        <Metric label="hours" value={formatHours(totals.hours)} />
        <Metric label="est. gross" value={formatAmount(totals.gross)} />
      </MetricRow>

      <View>
        <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {letters.map((l, i) => (
            <AppText key={i} variant="micro" muted style={styles.letter}>{l}</AppText>
          ))}
        </View>
        <View style={styles.grid}>
          {cells.map((c, i) => {
            const list = byDate[c.date] ?? [];
            const gross = list.reduce((n, s) => n + (s.earnings || 0), 0);
            const isToday = c.date === today;
            const isSel = c.date === selected;
            const pay = paydays.has(c.date);
            const label = [
              `${names[i % 7]} ${c.day} ${c.inMonth ? MONTHS[month] : ""}`.trim(),
              list.length ? `${list.length} shift${list.length === 1 ? "" : "s"}, ${formatAmount(gross)}` : "no shifts",
              pay ? "payday" : null,
              isToday ? "today" : null,
            ].filter(Boolean).join(", ");
            return (
              <Pressable
                key={c.date}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: isSel }}
                onPress={() => setSelected(c.date)}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.dayBox,
                    isSel && { backgroundColor: colors.accent },
                    !isSel && isToday && { borderColor: colors.accent, borderWidth: 1.5 },
                  ]}
                >
                  <AppText
                    style={[
                      styles.dayNum,
                      { color: isSel ? colors.onAccent : pay ? colors.warning : c.inMonth ? colors.text : colors.textMuted },
                      !c.inMonth && styles.faded,
                    ]}
                  >
                    {String(c.day)}
                  </AppText>
                  {list.length ? (
                    <AppText style={[styles.amount, { color: isSel ? colors.onAccent : colors.accentText }]} numberOfLines={1}>
                      {formatWholeAmount(gross)}
                    </AppText>
                  ) : (
                    <View style={styles.amountSpace} />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.legend}>
          <AppText variant="micro" style={{ color: colors.warning }}>Gold date: payday</AppText>
        </View>
      </View>

      <View style={styles.day}>
        <AppText variant="h3" accessibilityRole="header">{selected === today ? `Today, ${formatLongDate(selected)}` : formatLongDate(selected)}</AppText>
        {dayShifts.length ? (
          dayShifts.map((s) => <ShiftRow key={s.id} shift={s} today={today} showDate={false} busy={busyId === s.id} onOpen={onOpen} onTogglePaid={onTogglePaid} />)
        ) : (
          <View style={styles.empty}>
            <AppText muted>No shifts on this day.</AppText>
            <Button variant="tertiary" size="sm" onPress={() => onAdd(selected)}>Add a shift</Button>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[5] },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  navTitle: { flex: 1, alignItems: "center" },
  week: { flexDirection: "row", marginBottom: space[1] },
  letter: { width: `${100 / 7}%`, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, padding: 2 },
  dayBox: { minHeight: 48, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingVertical: space[1] },
  dayNum: { fontFamily: fonts.bodySemibold, fontSize: 15 },
  faded: { opacity: 0.45 },
  amount: { fontFamily: fonts.bodyMedium, fontSize: 10, marginTop: 1 },
  amountSpace: { height: 13 },
  legend: { marginTop: space[2] },
  day: { gap: space[3] },
  empty: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
