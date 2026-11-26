import type { ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { pageX, sectionGap, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/**
 * A screen: safe area, page padding and the cream (or dark) background.
 * Forms stay above the keyboard on both platforms: Expo apps are edge to
 * edge on Android, so the window no longer resizes for the keyboard and
 * KeyboardAvoidingView needs a behavior there too. A tap on a button while
 * the keyboard is open works first time.
 */
export function Screen({ children, edges = ["top"] }: { children: ReactNode; edges?: ("top" | "bottom")[] }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView style={styles.root} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: pageX, paddingTop: space[4], paddingBottom: space[12], gap: sectionGap },
});
