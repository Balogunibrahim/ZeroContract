// Money (web src/tabs/MoneyTab.jsx). How much have I earned, how much am I
// expecting, how much am I still owed, what will I take home, what is my
// real hourly rate. Actual figures are shown to the penny; estimates (tax,
// take home) are labelled and rounded to the pound. Every figure comes from
// the web finance engine.
//
// Not in the app yet: Compare shifts and the payslip checker (Zero+), which
// need their own screens, and the all time travel costs list.
import { useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useGo } from "@/features/useGo";
import { ArrowRight, CheckCircle2, Plus, Wallet } from "lucide-react-native";
import { AppText, Badge, Button, Card, EmptyState, ErrorState, Eyebrow, Metric, MetricRow, MoneyDisplay, PageHeader, Screen, SectionHeader, Skeleton, StatusChip, type Status } from "@/components/ui";
import { useUserData, type Shift } from "@/data/DataProvider";
import {
  allPaydays,
  defaultPayday,
  earningsBreakdown,
  formatAmount,
  formatDateRange,
  formatHours,
  formatMonthYear,
  formatShortDate,
  formatWholeAmount,
  moneySummary,
  monthRange,
  resolvePeriod,
  shiftsInPeriod,
  shiftStatus,
  taxEstimateForShifts,
  todayISO,
  weekRangeAt,
} from "@/shared";
import { Facts, PeriodControls, TakeHome, type FactRow, type PeriodKind, type TaxEstimate } from "@/features/money/MoneyParts";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const REGION_LABEL: Record<string, string> = { rest_of_uk: "England, Wales and NI", scotland: "Scotland" };
const OWED_PREVIEW = 4;
// The breakdown opens on the three answers people look for; the rest is a tap away.
const SUMMARY_ROWS = new Set(["Gross pay", "Estimated take home", "Real hourly rate"]);

type Summary = {
  earned: number;
  expected: number;
  unpaid: number;
  paid: number;
  workedCount: number;
  scheduledCount: number;
  unpaidCount: number;
  paidCount: number;
  hoursWorked: number;
  unpaidShifts: Shift[];
  travelWorked: number;
  travelSharePct: number | null;
};
type Breakdown = {
  gross: number;
  shiftCount: number;
  travel: number;
  hours: number;
  realRate: number | null;
  afterTravel: number;
  effectiveRate: number | null;
  tax: { incomeTax: number; ni: number; studentLoan: number; pension: number; takeHome: number; taxYears: string[] } | null;
};
type Range = { start: string; end: string };

const s = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function MoneyScreen() {
  const { colors } = useTheme();
  const { shifts, shiftsLoaded, shiftsError, refreshShifts, profile } = useUserData();
  const today = todayISO() as string;
  const weekStart = profile?.settings?.weekStart || "Mon";
  const [refreshing, setRefreshing] = useState(false);
  const [fullBreakdown, setFullBreakdown] = useState(false);

  const [kind, setKind] = useState<PeriodKind>("month");
  const [offset, setOffset] = useState(0);
  const paydays = useMemo(() => allPaydays(shifts) as string[], [shifts]);
  const [payday, setPayday] = useState<string | null>(null);
  const chosenPayday = payday ?? (defaultPayday(shifts, today) as string | null);
  const [custom, setCustom] = useState<Range>(() => ({ ...(monthRange(today) as Range) }));

  const period = useMemo(
    // The JS default (payday = null) types the parameter as null only.
    () => (resolvePeriod as unknown as (o: Record<string, unknown>) => Range | { type: string; payday: string } | null)({ kind, today, weekStart, offset, payday: chosenPayday, custom }),
    [kind, today, weekStart, offset, chosenPayday, custom],
  );
  const selected = useMemo(() => shiftsInPeriod(shifts, period) as Shift[], [shifts, period]);
  const m = useMemo(() => moneySummary(selected, today) as Summary, [selected, today]);
  const b = useMemo(() => earningsBreakdown({ allShifts: shifts, selected, profile }) as Breakdown, [shifts, selected, profile]);
  const taxEstimate = useMemo(() => taxEstimateForShifts(shifts, profile, today) as TaxEstimate | null, [shifts, profile, today]);
  const customError = kind === "custom" && custom.start && custom.end && custom.end < custom.start ? "The end date must be on or after the start date." : undefined;

  const range = kind === "week" ? (weekRangeAt(today, weekStart, offset) as Range) : kind === "month" ? (monthRange(today, offset) as Range) : null;
  const navLabel = range ? (kind === "week" ? formatDateRange(range.start, range.end) : formatMonthYear(range.start)) : "";
  const context =
    kind === "pay"
      ? chosenPayday
        ? `Paid on ${formatShortDate(chosenPayday)}`
        : "No pay period"
      : kind === "custom"
        ? period
          ? formatDateRange((period as Range).start, (period as Range).end)
          : "Choose dates"
        : navLabel;
  const owed = [...m.unpaidShifts].sort((a, c) => (a.date < c.date ? -1 : 1));

  const refresh = async () => {
    setRefreshing(true);
    await refreshShifts();
    setRefreshing(false);
  };
  const navigate = useGo();
  const addShift = () => navigate("addShift");

  const breakdownRows: FactRow[] = [
    { label: "Gross pay", value: formatAmount(b.gross), note: `${s(b.shiftCount, "shift")}, before tax` },
    ...(b.tax
      ? ([
          { label: "Income Tax", value: `−${formatWholeAmount(b.tax.incomeTax)}`, note: "estimate", kind: "est" },
          { label: "National Insurance", value: `−${formatWholeAmount(b.tax.ni)}`, note: "estimate", kind: "est" },
          ...(b.tax.studentLoan > 0 ? [{ label: "Student loan", value: `−${formatWholeAmount(b.tax.studentLoan)}`, note: "estimate", kind: "est" }] : []),
          ...(b.tax.pension > 0 ? [{ label: "Pension", value: `−${formatWholeAmount(b.tax.pension)}`, note: "estimate", kind: "est" }] : []),
          { label: "Estimated take home", value: formatWholeAmount(b.tax.takeHome), note: "this period, estimate", kind: "total" },
        ] as FactRow[])
      : []),
    { label: "Travel", value: b.travel > 0 ? `−${formatAmount(b.travel)}` : formatAmount(0), note: b.travel > 0 ? "getting there and back" : "no travel recorded" },
    ...(b.tax ? ([{ label: "Left after tax and travel", value: formatWholeAmount(b.afterTravel), note: "estimate", kind: "total" }] as FactRow[]) : []),
    { label: "Hours", value: formatHours(b.hours) },
    { label: "Real hourly rate", value: b.realRate === null ? "Not available" : `${formatAmount(b.realRate)}/h`, note: b.realRate === null ? null : "after travel, before tax" },
    ...(b.tax
      ? ([
          {
            label: "Effective hourly rate",
            value: b.effectiveRate === null ? "Not available" : `${formatAmount(b.effectiveRate)}/h`,
            note: b.effectiveRate === null ? null : "after tax and travel, estimate",
            kind: "est",
          },
        ] as FactRow[])
      : []),
  ];

  let body: React.ReactNode;
  if (!shiftsLoaded && shiftsError) {
    body = <ErrorState title="Couldn't load your money" description="Something went wrong while loading. Your shifts are safe; try again in a moment." retrying={refreshing} onRetry={refresh} />;
  } else if (!shiftsLoaded) {
    body = (
      <View style={styles.stack3} accessibilityLabel="Loading your earnings" accessibilityState={{ busy: true }}>
        <Skeleton variant="text" width="40%" />
        <Skeleton height={44} width="60%" />
        <Skeleton height={64} />
        <Skeleton height={160} />
      </View>
    );
  } else if (shifts.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={<Wallet size={26} color={colors.accentText} />}
          title="Your money starts with your first shift"
          description="Log a shift and Money shows what you've earned, what's still owed, and your estimated take home after tax and travel."
          action={
            <Button onPress={addShift} iconLeft={<Plus size={18} color={colors.onAccent} />}>
              Add a shift
            </Button>
          }
        />
      </Card>
    );
  } else {
    body = (
      <View style={styles.page}>
        {selected.length ? (
          <>
            <View style={styles.stack1}>
              <Eyebrow>{`Earned · ${context}`}</Eyebrow>
              <MoneyDisplay amount={m.earned} size="xl" />
              <AppText muted>
                {m.workedCount
                  ? `From ${s(m.workedCount, "shift")} worked · ${formatHours(m.hoursWorked)} · before tax`
                  : period
                    ? "No shifts worked in this period yet"
                    : "Choose a period to see your money"}
              </AppText>
              {m.expected > 0 ? (
                <AppText style={[styles.strong, { color: colors.accentText }]}>{`+ ${formatAmount(m.expected)} expected from ${s(m.scheduledCount, "scheduled shift")}`}</AppText>
              ) : null}
            </View>

            <MetricRow>
              <Metric label="Expected" value={formatAmount(m.expected)} hint="scheduled, before tax" />
              <Metric label="Unpaid" value={formatAmount(m.unpaid)} hint={m.unpaidCount ? `${s(m.unpaidCount, "shift")} owed` : "nothing owed"} />
              <Metric label="Paid" value={formatAmount(m.paid)} hint={`${s(m.paidCount, "shift")} marked paid`} />
            </MetricRow>
          </>
        ) : null}

        <PeriodControls
          kind={kind}
          setKind={(k) => {
            setKind(k);
            setOffset(0);
          }}
          label={navLabel}
          isCurrent={offset === 0}
          onPrev={() => setOffset((o) => o - 1)}
          onNext={() => setOffset((o) => o + 1)}
          onReset={() => setOffset(0)}
          paydays={paydays}
          payday={chosenPayday}
          setPayday={setPayday}
          today={today}
          custom={custom}
          setCustom={setCustom}
          customError={customError}
        />

        {selected.length ? (
          <>
            <View style={styles.section}>
              <SectionHeader
                title="Earnings breakdown"
                description={period ? `${context} · worked and scheduled shifts` : "Choose a period"}
                action={b.tax ? <Badge tone="outline">Includes estimates</Badge> : undefined}
              />
              <Facts rows={fullBreakdown ? breakdownRows : breakdownRows.filter((r) => SUMMARY_ROWS.has(r.label))} />
              <View style={styles.alignStart}>
                <Button variant="tertiary" size="sm" onPress={() => setFullBreakdown((v) => !v)} accessibilityState={{ expanded: fullBreakdown }}>
                  {fullBreakdown ? "Show less" : "See full breakdown"}
                </Button>
              </View>
              <AppText variant="micro" muted>
                {b.tax
                  ? `Tax is worked out over a whole tax year, so a period's tax and take home are its share of your ${b.tax.taxYears.length ? `${b.tax.taxYears.map((k) => k.replace("-", "/")).join(" and ")} ` : ""}tax year estimate, in proportion to what you earn in it. A rough estimate, not financial advice.`
                  : "Set your tax region in Profile to estimate tax and take home for this period."}
              </AppText>
            </View>

            <View style={styles.section}>
              <SectionHeader title="Still owed" action={m.unpaidCount > 0 ? <AppText style={styles.strong}>{formatAmount(m.unpaid)}</AppText> : undefined} />
              {m.unpaidCount === 0 ? (
                <View style={styles.row}>
                  <CheckCircle2 size={22} color={colors.success} />
                  <AppText style={styles.flex}>{m.workedCount ? "Every shift worked in this period is marked as paid." : "Nothing owed in this period."}</AppText>
                </View>
              ) : (
                <View style={styles.stack3}>
                  {owed.slice(0, OWED_PREVIEW).map((sh) => (
                    <View key={sh.id} style={[styles.owed, { borderBottomColor: colors.border }]}>
                      <View style={[styles.flex, styles.stack1]}>
                        <AppText style={styles.medium}>{`${formatShortDate(sh.date)} · ${sh.employer || "No employer"}`}</AppText>
                        <View style={styles.alignStart}>
                          <StatusChip status={shiftStatus(sh, today) as Status} />
                        </View>
                      </View>
                      <AppText style={styles.strong}>{formatAmount(sh.earnings)}</AppText>
                    </View>
                  ))}
                  <Button variant="outline" iconRight={<ArrowRight size={18} color={colors.accentText} />} onPress={() => navigate("unpaid")}>
                    {owed.length > OWED_PREVIEW ? `Review all ${owed.length} in Work` : "Review in Work"}
                  </Button>
                </View>
              )}
            </View>
          </>
        ) : (
          <Card variant="tint">
            <View style={styles.stack3}>
              <AppText variant="h3" accessibilityRole="header">
                {period ? `Nothing recorded for ${context}` : "Choose a period"}
              </AppText>
              <AppText muted>
                {period
                  ? "Shifts you work or plan in this period will show here, with what you earned and what you're owed."
                  : kind === "custom"
                    ? "Pick a start and end date to see your money for that range."
                    : "Add a payday to a shift to see pay periods here."}
              </AppText>
              {kind === "week" || kind === "month" ? (
                <Button variant="outline" onPress={() => setOffset((o) => o - 1)}>
                  {kind === "week" ? "See last week" : "See last month"}
                </Button>
              ) : null}
              <Button variant="tertiary" iconLeft={<Plus size={18} color={colors.accentText} />} onPress={addShift}>
                Add a shift
              </Button>
            </View>
          </Card>
        )}

        <TakeHome taxEstimate={taxEstimate} region={REGION_LABEL[profile?.tax_region ?? ""]} today={today} />

        <View style={styles.section}>
          <SectionHeader title="Travel" />
          <AppText>
            {m.travelWorked > 0 && m.travelSharePct !== null
              ? `Getting to work cost ${formatAmount(m.travelWorked)} on shifts worked in this period, about ${m.travelSharePct}% of what you earned.`
              : "No travel costs on shifts worked in this period."}
          </AppText>
        </View>
      </View>
    );
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accentText} colors={[colors.accentText]} />}>
      <PageHeader eyebrow="Earnings and pay" title="Money" />
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[8] },
  section: { gap: space[3] },
  stack1: { gap: space[1] },
  stack3: { gap: space[3] },
  row: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
  flex: { flex: 1 },
  strong: { fontFamily: fonts.bodySemibold },
  medium: { fontFamily: fonts.bodyMedium },
  owed: { flexDirection: "row", alignItems: "center", gap: space[3], paddingBottom: space[3], borderBottomWidth: StyleSheet.hairlineWidth },
  alignStart: { alignItems: "flex-start" },
});
