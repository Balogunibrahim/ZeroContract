import { Children, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type TextStyle } from "react-native";
import { fonts, fontSize, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useOnHero } from "@/theme/onHero";
import { currencyCode, formatAmount, formatterFor } from "@/shared";
import { AppText } from "../AppText";
import { Badge } from "./Badge";

export type MoneySize = "xl" | "lg" | "md" | "sm";

const SIZE: Record<MoneySize, TextStyle> = {
  xl: { fontSize: fontSize.display, fontFamily: fonts.displayBold },
  lg: { fontSize: fontSize.h1, fontFamily: fonts.displayBold },
  md: { fontSize: fontSize.h3, fontFamily: fonts.displayBold },
  sm: { fontSize: fontSize.body, fontFamily: fonts.displaySemibold },
};

type MoneyProps = {
  amount: number;
  currency?: string;
  size?: MoneySize;
  /** Adds a visible Estimate label: estimates never look like confirmed figures. */
  estimated?: boolean;
  /** Rounds to whole pounds and drops pence, for estimates. Display only. */
  wholePounds?: boolean;
  /** Shows "+" for positives. Negatives always carry a minus sign. */
  signed?: boolean;
  /** "auto": green positive, red negative (the sign still carries the meaning). */
  tone?: "neutral" | "auto";
};

type MoneyFormatter = { format: (n: number) => string; formatToParts?: (n: number) => Intl.NumberFormatPart[] };

/**
 * Splits a formatted amount into symbol, whole part and pence. Hermes on iOS
 * has Intl.NumberFormat but not formatToParts, so the formatted string is
 * split instead; both give the same pieces for the app's currencies.
 */
export function moneyParts(formatter: MoneyFormatter, value: number): { symbol: string; whole: string; pence: string } {
  if (typeof formatter.formatToParts === "function") {
    const parts = formatter.formatToParts(value);
    const pick = (...types: string[]) => parts.filter((p) => types.includes(p.type)).map((p) => p.value).join("");
    return { symbol: pick("currency"), whole: pick("integer", "group"), pence: pick("decimal", "fraction") };
  }
  const text = formatter.format(value);
  const m = /^(\D*?)(\d[\d,]*)(\.\d+)?(\D*)$/.exec(text);
  if (!m) return { symbol: "", whole: text, pence: "" };
  return { symbol: `${m[1] ?? ""}${m[4] ?? ""}`.trim(), whole: m[2] ?? "", pence: m[3] ?? "" };
}

/**
 * A money figure, formatted by the web app's own formatter (shared), with
 * the same rules: pence smaller on large sizes, true minus sign, and a
 * spoken label that says "about" and "estimate" where they apply.
 */
export function MoneyDisplay({ amount, currency, size = "lg", estimated = false, wholePounds = false, signed = false, tone = "neutral" }: MoneyProps) {
  const { colors } = useTheme();
  const hero = useOnHero();
  const code = currency ?? currencyCode();
  const n = wholePounds ? Math.round(Number(amount) || 0) : Number(amount) || 0;
  const { symbol, whole, pence: fraction } = moneyParts(formatterFor(code), Math.abs(n));
  const pence = wholePounds ? "" : fraction;
  const sign = n < 0 ? "−" : signed && n > 0 ? "+" : "";
  const split = size === "xl" || size === "lg";
  const base = SIZE[size];
  const color = hero ? colors.onHero : tone === "auto" && n < 0 ? colors.danger : tone === "auto" && n > 0 ? colors.success : colors.text;
  const spoken = `${wholePounds ? `about ${formatAmount(n, code, { signed }).replace(/\.00$/, "")}` : formatAmount(n, code, { signed })}${estimated ? ", estimate" : ""}`;
  const big = base.fontSize ?? 16;
  // Each line is tall enough for the font's ascenders: iOS clipped the top
  // of large figures when the line height was close to the font size.
  const main = [styles.money, base, { color, lineHeight: Math.round(big * 1.3) }];
  const small = [styles.money, { fontSize: big * 0.62, lineHeight: Math.round(big * 0.62 * 1.3), fontFamily: fonts.displaySemibold, color }];

  // Separate texts on a shared baseline, not text nested in text: nested
  // runs of different sizes are what iOS clipped.
  const figure = split ? (
    <View accessible accessibilityRole="text" accessibilityLabel={spoken} style={styles.split}>
      {sign ? <AppText style={main}>{sign}</AppText> : null}
      <AppText style={small}>{symbol}</AppText>
      <AppText style={main}>{whole}</AppText>
      {pence ? <AppText style={small}>{pence}</AppText> : null}
    </View>
  ) : (
    <AppText accessibilityLabel={spoken} accessibilityRole="text" style={main}>
      {`${sign}${symbol}${whole}${pence}`}
    </AppText>
  );
  if (!estimated) return figure;
  return (
    <View style={styles.wrap}>
      {figure}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Badge tone="outline">Estimate</Badge>
      </View>
    </View>
  );
}

/**
 * Two or three Metrics side by side. At large text sizes they stack, so
 * amounts like £1,234.56 never wrap or clip in a third of the screen.
 */
export function MetricRow({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.3;
  return (
    <View testID="metric-row" style={stacked ? styles.metricStack : styles.metricRow}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={stacked ? undefined : styles.metricCell}>{child}</View>
      ))}
    </View>
  );
}

/** Small labelled figure for rows of two or three metrics. */
export function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { colors } = useTheme();
  const hero = useOnHero();
  const muted = hero ? colors.onHeroMuted : colors.textMuted;
  return (
    <View style={styles.metric} accessible accessibilityLabel={[value, label, hint].filter(Boolean).join(", ")}>
      <AppText style={[styles.metricValue, { color: hero ? colors.onHero : colors.text }]}>{value}</AppText>
      <AppText variant="micro" style={{ color: muted }}>{label}</AppText>
      {hint ? <AppText variant="micro" style={{ color: muted }}>{hint}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  money: { letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  split: { flexDirection: "row", alignItems: "baseline", flexWrap: "nowrap" },
  wrap: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  metric: { gap: 2, minWidth: 0 },
  metricRow: { flexDirection: "row", gap: space[3] },
  metricCell: { flex: 1, minWidth: 0 },
  metricStack: { gap: space[3] },
  metricValue: { fontFamily: fonts.displayBold, fontSize: fontSize.h3, lineHeight: fontSize.h3 * 1.1, fontVariant: ["tabular-nums"] },
});
