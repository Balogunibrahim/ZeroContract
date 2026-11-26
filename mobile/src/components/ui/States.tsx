import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { WifiOff } from "lucide-react-native";
import { fonts, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useAnnounce } from "@/theme/announce";
import { AppText } from "../AppText";
import { Button } from "./Button";

/**
 * Nothing here yet. Always says what to do next, usually with one action
 * (spec: empty states explain the next step).
 */
export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      {icon ? (
        <View style={[styles.icon, { backgroundColor: colors.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {icon}
        </View>
      ) : null}
      <AppText variant="h3" accessibilityRole="header" style={styles.center}>{title}</AppText>
      {description ? <AppText muted style={styles.center}>{description}</AppText> : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

/**
 * Couldn't load. Same words as the web app's ScreenStatus: tells the user
 * whether they are offline, and offers to try again.
 */
export function ErrorState({
  title = "Couldn't load your data",
  offline = false,
  description,
  retrying = false,
  onRetry,
}: {
  title?: string;
  offline?: boolean;
  description?: string;
  retrying?: boolean;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  const text = description ?? (offline ? "You're offline. Connect to the internet, then try again." : "Something went wrong while loading. Try again in a moment.");
  useAnnounce(`${title}. ${text}`);
  return (
    <View accessibilityRole="alert">
      <EmptyState
        icon={<WifiOff size={26} color={colors.accentText} />}
        title={title}
        description={text}
        action={onRetry ? <Button loading={retrying} onPress={onRetry}>{retrying ? "Trying again" : "Try again"}</Button> : undefined}
      />
    </View>
  );
}

/**
 * Thin strip shown while offline (web OfflineBanner). The web text also
 * promises that new shifts are kept on the device; the app only says that
 * once its offline queue exists (Phase 6), via `message`.
 */
export function OfflineBanner({ message = "No internet connection." }: { message?: string }) {
  const { colors } = useTheme();
  useAnnounce(message);
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: colors.warningBg }]}>
      <AppText variant="small" style={[styles.center, { color: colors.warning, fontFamily: fonts.bodySemibold }]}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", gap: space[3], paddingVertical: space[8], paddingHorizontal: space[5] },
  icon: { width: 56, height: 56, borderRadius: radius.card, alignItems: "center", justifyContent: "center" },
  center: { textAlign: "center" },
  action: { marginTop: space[1] },
  banner: { paddingVertical: space[3], paddingHorizontal: space[4] },
});
