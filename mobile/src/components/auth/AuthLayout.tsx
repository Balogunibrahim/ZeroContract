import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { AppText, Screen } from "@/components/ui";
import { radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useAnnounce } from "@/theme/announce";

/** The Zero Contract ring, as in the app icon and web logo. */
function BrandMark() {
  return (
    <Svg width={44} height={44} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="ring" x1="20" y1="80" x2="80" y2="20" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#5FE3A9" />
          <Stop offset="1" stopColor="#F0C766" />
        </LinearGradient>
      </Defs>
      <Circle cx="50" cy="50" r="30" stroke="rgba(13,61,46,0.12)" strokeWidth={13} fill="none" />
      <Circle cx="50" cy="50" r="30" stroke="url(#ring)" strokeWidth={13} strokeLinecap="round" strokeDasharray="147 189" fill="none" transform="rotate(-90 50 50)" />
    </Svg>
  );
}

/** Shared frame for the sign in, sign up and recovery screens (web AuthLayout). */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Screen edges={["top", "bottom"]}>
      <View style={styles.head}>
        <BrandMark />
        <AppText variant="h1" accessibilityRole="header">{title}</AppText>
        {subtitle ? <AppText muted>{subtitle}</AppText> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </Screen>
  );
}

/** Error (announced immediately) or information (announced politely). */
export function FormMessage({ tone, children }: { tone: "error" | "info"; children: string }) {
  const { colors } = useTheme();
  const error = tone === "error";
  useAnnounce(children); // iOS has no live regions
  return (
    <View
      accessibilityRole={error ? "alert" : "text"}
      accessibilityLiveRegion={error ? "assertive" : "polite"}
      style={[styles.message, { backgroundColor: error ? colors.dangerBg : colors.successBg }]}
    >
      <AppText variant="small" style={{ color: error ? colors.danger : colors.success }}>{children}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: space[2], paddingTop: space[6] },
  body: { gap: space[4] },
  message: { borderRadius: radius.md, paddingVertical: space[3], paddingHorizontal: space[4] },
});
