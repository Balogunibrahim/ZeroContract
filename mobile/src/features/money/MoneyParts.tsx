// Money pieces (web src/tabs/MoneyTab.jsx): the period controls, a facts
// list and the tax year take home card. Every figure is passed in from the
// web finance engine; nothing is calculated here.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { AppText, Badge, Button, Card, Chip, Eyebrow, IconButton, Input, MoneyDisplay } from "@/components/ui";
import { formatAmount, formatShortDate, formatWholeAmount, PERIODS, takeHomeSplit, taxYearFor } from "@/shared";
import { fonts, heroOverlay, radius, space, splitColors } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export type FactRow = { label: string; value: string; note?: string | null; kind?: "est" | "total" };

export function Facts({ rows }: { rows: FactRow[] }) {
  const { colors } = useTheme();
  return (
    <View>
      {rows.map((r) => (
        <View
          key={r.label}
          style={[styles.fact, { borderBottomColor: colors.border }]}
          accessible
          accessibilityLabel={[r.label, r.value, r.note].filter(Boolean).join(", ")}
        >
          <AppText variant="small" muted={r.kind !== "total"} style={[styles.factLabel, r.kind === "total" && styles.strong]}>{r.label}</AppText>
          <View style={styles.factValue}>
            <AppText style={[styles.right, r.kind === "total" ? styles.strong : styles.medium]}>{r.value}</AppText>
            {r.note ? <AppText variant="micro" muted style={styles.right}>{r.note}</AppText> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export type PeriodKind = "week" | "month" | "pay" | "custom";

export function PeriodControls({
  kind,
  setKind,
  label,
  isCurrent,
  onPrev,
  onNext,
  onReset,
  paydays,
  payday,
  setPayday,
  today,
  custom,
  setCustom,
  customError,
}: {
  kind: PeriodKind;
  setKind: (k: PeriodKind) => void;
  label: string;
  isCurrent: boolean;
  onPrev: () => void;
  onNext: () => void;
  onReset: () => void;
  paydays: string[];
  payday: string | null;
  setPayday: (d: string) => void;
  today: string;
  custom: { start: string; end: string };
  setCustom: (c: { start: string; end: string }) => void;
  customError?: string;
}) {
  const { colors } = useTheme();
  const unit = kind === "week" ? "week" : "month";
  return (
    <View style={styles.stack3}>
      <View style={styles.chips} accessibilityLabel="Period">
        {(PERIODS as { id: PeriodKind; label: string }[]).map((p) => (
          <Chip key={p.id} selected={kind === p.id} onPress={() => setKind(p.id)}>{p.label}</Chip>
        ))}
      </View>
      {kind === "week" || kind === "month" ? (
        <View style={styles.nav}>
          <IconButton label={`Previous ${unit}`} onPress={onPrev}>
            <ChevronLeft size={20} color={colors.text} />
          </IconButton>
          <View style={styles.navTitle}>
            <AppText variant="h3" accessibilityLiveRegion="polite">{label}</AppText>
            {isCurrent ? (
              <AppText variant="small" muted>{`This ${unit}`}</AppText>
            ) : (
              <Button variant="tertiary" size="sm" onPress={onReset}>{`Back to this ${unit}`}</Button>
            )}
          </View>
          <IconButton label={`Next ${unit}`} onPress={onNext}>
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
        </View>
      ) : null}
      {kind === "pay" ? (
        paydays.length ? (
          <View style={styles.stack2}>
            <AppText variant="small" muted>Shifts you recorded as paid on this date</AppText>
            <View style={styles.chips}>
              {paydays.map((d) => (
                <Chip key={d} selected={payday === d} onPress={() => setPayday(d)}>
                  {`${formatShortDate(d)}${d === today ? " (today)" : d > today ? " (coming up)" : ""}`}
                </Chip>
              ))}
            </View>
          </View>
        ) : (
          <AppText variant="small" muted>No paydays recorded yet. Add a payday when you add or edit a shift to see pay periods here.</AppText>
        )
      ) : null}
      {kind === "custom" ? (
        <View style={styles.pair}>
          <View style={styles.half}>
            <Input label="From" value={custom.start} onChangeText={(v) => setCustom({ ...custom, start: v.trim() })} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} />
          </View>
          <View style={styles.half}>
            <Input label="To" value={custom.end} onChangeText={(v) => setCustom({ ...custom, end: v.trim() })} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} error={customError} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

type TaxYear = { key: string; start: string; end: string };
export type TaxEstimate = {
  taxYear: TaxYear;
  estimatedTakeHome?: number;
  estimatedIncomeTax?: number;
  estimatedNI?: number;
  estimatedStudentLoan?: number;
  estimatedPension?: number;
  shiftCount: number;
};
type Split = { gross: number; keepPence: number | null; effectivePct: number; parts: { key: keyof typeof splitColors; value: number; pct: number }[] };

const taxYearLabel = (ty: TaxYear) => `${ty.key.replace("-", "/")} tax year`;
const taxYearDates = (ty: TaxYear) => {
  const f = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${f(ty.start)} to ${f(ty.end)}`;
};
const PART_LABEL: Record<string, string> = { home: "Take home (tax year)", tax: "Income Tax", ni: "National Insurance", loan: "Student loan", pension: "Pension" };

/** Tax year take home: always labelled with its tax year, never the selected period. */
export function TakeHome({ taxEstimate, region, today }: { taxEstimate: TaxEstimate | null; region?: string; today: string }) {
  const [showMaths, setShowMaths] = useState(false);
  if (!taxEstimate) {
    const year = taxYearLabel(taxYearFor(today) as TaxYear);
    return (
      <Card>
        <View style={styles.stack2}>
          <Eyebrow>{`Estimate · ${year}`}</Eyebrow>
          <AppText variant="h3" accessibilityRole="header">Estimated take home</AppText>
          <AppText muted>{`Set your tax region in Profile to see an estimate of tax and take home for the ${year}.`}</AppText>
        </View>
      </Card>
    );
  }
  const takeHome = taxEstimate.estimatedTakeHome || 0;
  const split = takeHomeSplit(taxEstimate) as Split;
  const year = taxYearLabel(taxEstimate.taxYear);
  const parts = split.parts.map((p) => ({ ...p, label: PART_LABEL[p.key] ?? p.key }));
  const maths: FactRow[] = [
    { label: `Gross earnings, ${year}`, value: formatAmount(split.gross) },
    { label: "Income Tax", value: `−${formatAmount(taxEstimate.estimatedIncomeTax || 0)}` },
    { label: "National Insurance", value: `−${formatAmount(taxEstimate.estimatedNI || 0)}` },
    ...((taxEstimate.estimatedStudentLoan ?? 0) > 0 ? [{ label: "Student loan", value: `−${formatAmount(taxEstimate.estimatedStudentLoan)}` }] : []),
    ...((taxEstimate.estimatedPension ?? 0) > 0 ? [{ label: "Pension", value: `−${formatAmount(taxEstimate.estimatedPension)}` }] : []),
    { label: `Estimated take home, ${year}`, value: formatAmount(takeHome), kind: "total" },
  ];

  return (
    <Card variant="hero">
      <View style={styles.stack4}>
        <View style={styles.between}>
          <View style={[styles.stack1, styles.flex]}>
            <Eyebrow>{`Whole tax year · ${taxYearDates(taxEstimate.taxYear)}`}</Eyebrow>
            <AppText variant="h3" accessibilityRole="header">{`Estimated take home, ${year}`}</AppText>
          </View>
          <Badge tone="gold">Estimate</Badge>
        </View>
        <View style={styles.stack1}>
          <MoneyDisplay amount={takeHome} size="xl" wholePounds />
          <AppText variant="small" muted>
            {`From ${formatWholeAmount(split.gross)} gross across ${taxEstimate.shiftCount} shift${taxEstimate.shiftCount === 1 ? "" : "s"} in the ${year}, worked and scheduled. Not the period selected above.${split.keepPence !== null ? ` You keep about ${split.keepPence}p of every £1.` : ""}`}
          </AppText>
        </View>
        <View
          style={styles.split}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${year}: ${parts.map((p) => `${p.label} about ${formatWholeAmount(p.value)}`).join(", ")}`}
        >
          {parts.map((p) => (
            <View key={p.key} style={{ width: `${p.pct}%`, backgroundColor: splitColors[p.key] }} />
          ))}
        </View>
        <View style={styles.stack2} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {parts.map((p) => (
            <View key={p.key} style={styles.legend}>
              <View style={[styles.dot, { backgroundColor: splitColors[p.key] }]} />
              <AppText variant="small" style={styles.flex}>{p.label}</AppText>
              <AppText variant="small">{formatWholeAmount(p.value)}</AppText>
            </View>
          ))}
        </View>
        <View style={styles.alignStart}>
          <Button variant="onHero" size="sm" onPress={() => setShowMaths((v) => !v)} accessibilityState={{ expanded: showMaths }}>
            {showMaths ? "Hide the maths" : "See the maths"}
          </Button>
        </View>
        {showMaths ? <Facts rows={maths} /> : null}
        <AppText variant="micro" muted>
          {`Effective rate ${split.effectivePct.toFixed(1)}% for the ${year}${region ? ` · ${region}` : ""}. This covers the whole tax year, not the week, month or pay period selected above. A rough estimate, not financial advice.`}
        </AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack1: { gap: space[1] },
  stack2: { gap: space[2] },
  stack3: { gap: space[3] },
  stack4: { gap: space[4] },
  flex: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  navTitle: { flex: 1, alignItems: "center" },
  pair: { flexDirection: "row", gap: space[3] },
  half: { flex: 1 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[2] },
  fact: { flexDirection: "row", gap: space[3], paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth },
  factLabel: { flex: 1 },
  factValue: { alignItems: "flex-end", maxWidth: "55%" },
  right: { textAlign: "right" },
  strong: { fontFamily: fonts.bodySemibold },
  medium: { fontFamily: fonts.bodyMedium },
  split: { flexDirection: "row", height: 12, borderRadius: radius.pill, overflow: "hidden", backgroundColor: heroOverlay.skeleton },
  legend: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dot: { width: 10, height: 10, borderRadius: 3 },
  alignStart: { alignItems: "flex-start" },
});
