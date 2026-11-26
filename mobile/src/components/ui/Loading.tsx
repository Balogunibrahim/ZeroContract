import { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, StyleSheet, View, type DimensionValue } from "react-native";
import { heroOverlay, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useOnHero } from "@/theme/onHero";
import { AppText } from "../AppText";
import { Eyebrow } from "./Card";

/** True when the user asked the system to reduce motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduced(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

/**
 * Placeholder block while content loads. Hidden from screen readers; the
 * loading region announces itself instead. Pulses unless motion is reduced.
 */
export function Skeleton({
  variant = "block",
  width = "100%",
  height,
  lines = 1,
}: {
  variant?: "text" | "block" | "circle";
  width?: DimensionValue;
  height?: number;
  lines?: number;
}) {
  const { colors } = useTheme();
  const hero = useOnHero();
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  const bg = hero ? heroOverlay.skeleton : colors.skeleton;
  const shape = (w: DimensionValue, key?: number) => {
    const h = height ?? (variant === "text" ? 14 : variant === "circle" ? 40 : 16);
    return (
      <Animated.View
        key={key}
        style={{
          width: variant === "circle" ? h : w,
          height: h,
          borderRadius: variant === "circle" ? h / 2 : variant === "text" ? radius.xs : radius.md,
          backgroundColor: bg,
          opacity: pulse,
        }}
      />
    );
  };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: space[2], width }}>
      {variant === "text" && lines > 1
        ? Array.from({ length: lines }, (_, i) => shape(i === lines - 1 ? "60%" : "100%", i))
        : shape("100%")}
    </View>
  );
}

/** Spinner with a spoken label. */
export function Spinner({ size = "large", label = "Loading" }: { size?: "small" | "large"; label?: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size={size} color={colors.accentText} />
    </View>
  );
}

/** Full screen loading state, e.g. "Loading your ledger". */
export function LoadingScreen({ label = "Loading" }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]} accessibilityLiveRegion="polite">
      <Spinner label={label} />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Eyebrow>{label}</Eyebrow>
      </View>
    </View>
  );
}

/** Inline loading for one section of a screen. */
export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <View style={styles.block}>
      <Spinner label={label} />
      <AppText variant="small" muted accessibilityElementsHidden>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[4] },
  block: { alignItems: "center", justifyContent: "center", gap: space[3], paddingVertical: space[10] },
});
