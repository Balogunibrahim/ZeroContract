// The Privacy Policy, generated word for word from the web app's policy
// (scripts/privacy-policy.mjs), reachable signed in or out.
import { StyleSheet, Text, View } from "react-native";
import { AppText, Screen } from "@/components/ui";
import { privacyPolicy } from "@/legal/privacyPolicy.generated";
import type { Inline } from "@/legal/types";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

function Runs({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <Text key={i} style={p.bold ? styles.bold : undefined}>{p.text}</Text>
      ))}
    </>
  );
}

export default function PrivacyScreen() {
  const { colors } = useTheme();
  return (
    <Screen edges={["bottom"]}>
      <View style={styles.head}>
        <AppText variant="label" style={{ color: colors.accentText }}>Zero Contract</AppText>
        <AppText variant="h1" accessibilityRole="header">Privacy Policy</AppText>
        <AppText variant="small" muted>Last updated: {privacyPolicy.updated}</AppText>
      </View>
      {privacyPolicy.sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <AppText variant="h3" accessibilityRole="header">{section.title}</AppText>
          {section.blocks.map((block, i) =>
            block.type === "paragraph" ? (
              <AppText key={i} variant="small" muted style={styles.text}><Runs parts={block.parts} /></AppText>
            ) : (
              <View key={i} style={styles.list}>
                {block.items.map((item, j) => (
                  <View key={j} style={styles.item}>
                    <AppText variant="small" muted accessibilityElementsHidden>•</AppText>
                    <AppText variant="small" muted style={[styles.text, styles.itemText]}><Runs parts={item} /></AppText>
                  </View>
                ))}
              </View>
            ),
          )}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space[1], paddingTop: space[2] },
  section: { gap: space[2] },
  text: { lineHeight: 22 },
  bold: { fontFamily: fonts.bodySemibold },
  list: { gap: space[2] },
  item: { flexDirection: "row", gap: space[2] },
  itemText: { flex: 1 },
});
