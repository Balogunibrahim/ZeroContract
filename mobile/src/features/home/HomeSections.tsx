// Home sections, ported from src/tabs/HomeTab.jsx and
// src/components/home/HomeStates.jsx. Same wording, same figures: every
// value comes from the web finance engine (lib/finance/home.js).
import { StyleSheet, View } from "react-native";
import { Car, CalendarPlus, CheckCircle2, History, MoonStar, Plus } from "lucide-react-native";
import { AppText, Badge, Button, Card, Eyebrow, Metric, MetricRow, MoneyDisplay, SectionHeader, Skeleton, StatusChip } from "@/components/ui";
import { dayLabel, formatAmount, formatHours, formatShortDate, isOvernight } from "@/shared";
import type { Shift } from "@/data/DataProvider";
import { fonts, palette, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export type Clock = { date: string; minutes: number };
export type Week = { start: string; end: string; earned: number; hours: number; realRate: number | null; scheduledCount: number; scheduledEarnings: number };
export type Unpaid = { count: number; amount: number };
export type Insight = { id: string; text: string; action: { label: string; target: string } | null };

/** The plus on the main Add shift buttons, in the button's text colour. */
function AddIcon() {
  const { colors } = useTheme();
  return <Plus size={20} color={colors.onAccent} />;
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function NextShiftCard({ shift, clock, onView }: { shift: Shift; clock: Clock; onView: () => void }) {
  const { colors } = useTheme();
  const overnight = isOvernight(shift);
  const started = shift.date < clock.date || (shift.date === clock.date && !!shift.start && clock.minutes >= toMinutes(shift.start));
  return (
    <Card variant="hero">
      <View style={styles.stack4}>
        <View style={styles.between}>
          <Eyebrow>Next shift</Eyebrow>
          {started ? <Badge tone="gold">In progress</Badge> : null}
        </View>
        <View style={styles.stack1}>
          <AppText variant="h3">
            {dayLabel(shift.date, clock.date)}
            <AppText variant="h3" muted>{` · ${formatShortDate(shift.date)}`}</AppText>
          </AppText>
          {shift.start && shift.end ? (
            <AppText variant="display">{`${shift.start}–${shift.end}`}</AppText>
          ) : (
            <AppText variant="h2">Times not set</AppText>
          )}
          <View style={styles.row}>
            <AppText style={styles.strong}>{shift.employer || "No employer set"}</AppText>
            {overnight ? (
              <View style={styles.row}>
                <MoonStar size={14} color={colors.onHeroMuted} />
                <AppText variant="small" muted>Ends next day</AppText>
              </View>
            ) : null}
          </View>
        </View>
        <View style={[styles.between, styles.end]}>
          <View style={styles.stack1}>
            <Eyebrow>Expected pay</Eyebrow>
            <MoneyDisplay amount={shift.earnings} size="lg" />
            <AppText variant="small" muted>{`Before tax · ${formatHours(shift.hours)}`}</AppText>
          </View>
          {shift.travelCost > 0 ? (
            <View style={styles.row}>
              <Car size={16} color={colors.onHeroMuted} />
              <AppText variant="small" muted>{`${formatAmount(shift.travelCost)} travel`}</AppText>
            </View>
          ) : null}
        </View>
        <Button variant="onHero" block onPress={onView}>View shift</Button>
      </View>
    </Card>
  );
}

export function ThisWeek({ week }: { week: Week }) {
  return (
    <View style={styles.section}>
      <SectionHeader eyebrow="This week" title="What you've earned" />
      <Card>
        <View style={styles.stack4}>
          {week.hours > 0 || week.earned > 0 ? (
            <MetricRow>
              <Metric label="Earned" value={formatAmount(week.earned)} />
              <Metric label="Hours worked" value={formatHours(week.hours)} />
              <Metric
                label="Real hourly rate"
                value={week.realRate === null ? "—" : formatAmount(week.realRate)}
                hint={week.realRate === null ? undefined : "after travel"}
              />
            </MetricRow>
          ) : (
            <AppText>{"Nothing worked yet this week."}</AppText>
          )}
          <AppText variant="small" muted>
            {`${formatShortDate(week.start)} to ${formatShortDate(week.end)} · before tax`}
            {week.scheduledCount > 0 ? ` · ${formatAmount(week.scheduledEarnings)} more scheduled` : ""}
          </AppText>
        </View>
      </Card>
    </View>
  );
}

export function MoneyToChase({ unpaid, onReview }: { unpaid: Unpaid; onReview: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <SectionHeader eyebrow="Money to chase" title={unpaid.count ? "Still marked unpaid" : "All caught up"} />
      <Card>
        {unpaid.count ? (
          <View style={styles.stack4}>
            <View style={[styles.between, styles.end]}>
              <View style={styles.stack1}>
                <MoneyDisplay amount={unpaid.amount} size="lg" />
                <AppText variant="small" muted>{`from ${unpaid.count} completed shift${unpaid.count === 1 ? "" : "s"}`}</AppText>
              </View>
              <StatusChip status="unpaid" />
            </View>
            <Button variant="outline" block onPress={onReview}>Review unpaid shifts</Button>
          </View>
        ) : (
          <View style={[styles.row, styles.top]}>
            <CheckCircle2 size={22} color={colors.success} />
            <AppText style={styles.flex}>Every completed shift is marked as paid.</AppText>
          </View>
        )}
      </Card>
    </View>
  );
}

export function ZeroSays({ insight, onAction }: { insight: Insight; onAction: (target: string) => void }) {
  const { colors } = useTheme();
  return (
    <Card variant="tint">
      <View style={styles.stack3}>
        <View style={styles.row}>
          <View style={[styles.zMark, { backgroundColor: colors.hero }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppText style={styles.zLetter}>Z</AppText>
          </View>
          <AppText variant="label" accessibilityRole="header" muted>Zero says</AppText>
        </View>
        <AppText variant="bodyLg" style={styles.insight}>{insight.text}</AppText>
        {insight.action ? (
          <View style={styles.alignStart}>
            <Button variant="tertiary" onPress={() => onAction(insight.action!.target)}>{insight.action.label}</Button>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** While the first load runs: the Home layout in outline, plus Add shift. */
export function HomeLoading({ onAddShift }: { onAddShift: () => void }) {
  return (
    <View style={styles.page} accessibilityLabel="Loading your shifts" accessibilityState={{ busy: true }}>
      <Card variant="hero">
        <View style={styles.stack4} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Eyebrow>Next shift</Eyebrow>
          <Skeleton variant="text" width="55%" />
          <Skeleton height={40} width="80%" />
          <Skeleton variant="text" width="40%" />
          <Skeleton height={44} />
        </View>
      </Card>
      <Button block size="lg" raised iconLeft={<AddIcon />} onPress={onAddShift}>Add shift</Button>
      <View style={styles.section} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SectionHeader eyebrow="This week" title="What you've earned" />
        <Card>
          <Skeleton lines={2} variant="text" />
        </Card>
      </View>
    </View>
  );
}

/** A refresh failed after a good load: the figures shown may be out of date. */
export function HomeRefreshError({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.warning, { backgroundColor: colors.warningBg }]}>
      <AppText variant="small" style={styles.flex}>
        <AppText variant="small" style={styles.strong}>{"Couldn't refresh your shifts."}</AppText>{" Showing what was last loaded."}
      </AppText>
      <Button size="sm" variant="secondary" loading={retrying} onPress={onRetry}>{retrying ? "Refreshing" : "Try again"}</Button>
    </View>
  );
}

/** No shifts recorded at all: the first run welcome. */
export function HomeFirstShift({ onAddShift }: { onAddShift: () => void }) {
  const { colors } = useTheme();
  return (
    <Card variant="tint">
      <View style={styles.stack4}>
        <View style={[styles.stateIcon, { backgroundColor: colors.accentSoft }]}>
          <CalendarPlus size={22} color={colors.accentText} />
        </View>
        <View style={styles.stack2}>
          <Eyebrow>Welcome to ZeroContract</Eyebrow>
          <AppText variant="h2" accessibilityRole="header">Add your first shift</AppText>
          <AppText muted>
            {"ZeroContract keeps track of the shifts you work, what you've earned and what you're still owed. Log a shift you've worked or one coming up to get started."}
          </AppText>
        </View>
        <Button block size="lg" raised iconLeft={<AddIcon />} onPress={onAddShift}>Add a shift</Button>
      </View>
    </Card>
  );
}

/** Shifts recorded, but none coming up. */
export function HomeNothingPlanned({ onAddShift, onSeePast }: { onAddShift: () => void; onSeePast: () => void }) {
  const { colors } = useTheme();
  return (
    <Card variant="tint">
      <View style={styles.stack4}>
        <View style={styles.stack2}>
          <Eyebrow>Next shift</Eyebrow>
          <AppText variant="h2" accessibilityRole="header">No shifts planned</AppText>
          <AppText muted>{"Add your next shift to see when you're working and what you'll earn."}</AppText>
        </View>
        <View style={styles.stack2}>
          <Button block size="lg" raised iconLeft={<AddIcon />} onPress={onAddShift}>Add your next shift</Button>
          <Button block variant="tertiary" iconLeft={<History size={18} color={colors.accentText} />} onPress={onSeePast}>See past shifts</Button>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
  section: { gap: space[3] },
  stack1: { gap: space[1] },
  stack2: { gap: space[2] },
  stack3: { gap: space[3] },
  stack4: { gap: space[4] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[4], flexWrap: "wrap" },
  end: { alignItems: "flex-end" },
  top: { alignItems: "flex-start", flexWrap: "nowrap" },
  flex: { flex: 1 },
  strong: { fontFamily: fonts.bodySemibold },
  insight: { fontFamily: fonts.bodyMedium },
  alignStart: { alignItems: "flex-start", marginLeft: -space[3] },
  zMark: { width: 28, height: 28, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  zLetter: { fontFamily: fonts.displayBold, color: palette.gold500 },
  stateIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  warning: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4], borderRadius: radius.md },
});
