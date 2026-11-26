import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { pageX, sectionGap, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/** A tab screen: safe area, page padding and the cream (or dark) background. */
export function Screen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={["top"]} style={[styles.root, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: pageX, paddingTop: space[4], paddingBottom: space[12], gap: sectionGap },
});
