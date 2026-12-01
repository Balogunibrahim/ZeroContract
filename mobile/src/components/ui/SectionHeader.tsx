import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "@/theme/tokens";
import { AppText } from "../AppText";
import { Eyebrow } from "./Card";

/** Heading for a section of a screen, with an optional small action (e.g. "See all"). */
export function SectionHeader({ eyebrow, title, description, action }: { eyebrow?: string; title?: string; description?: string; action?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        {title ? <AppText variant="h3" accessibilityRole="header">{title}</AppText> : null}
        {description ? <AppText variant="small" muted>{description}</AppText> : null}
      </View>
      {action}
    </View>
  );
}

/**
 * Screen title block: the screen's one top level heading. Tabs drop the
 * eyebrow (the tab bar already names the screen) so content starts higher;
 * Home keeps it for the date.
 */
export function PageHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <View style={[styles.row, styles.page]}>
      <View style={styles.text}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <AppText variant="h1" accessibilityRole="header">{title}</AppText>
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: space[3] },
  text: { flex: 1, gap: space[1], minWidth: 0 },
  page: { marginBottom: 0, minHeight: 44 },
});
