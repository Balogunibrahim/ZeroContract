// Zero, while the assistant is being redesigned (owner decision, 1 Dec 2026).
// Instead of a dead end, the tab gives today's insight from your own shifts
// (the same one as Home) and says honestly what is coming. It promises no
// feature that isn't decided yet.
import { StyleSheet, View } from "react-native";
import { useGo, UNPAID_INSIGHTS } from "@/features/useGo";
import { AppText, Badge, Card, PageHeader, Screen, Skeleton } from "@/components/ui";
import { useUserData } from "@/data/DataProvider";
import { homeInsight, londonClock, nextUpcomingShift, unpaidSummary, weekSummary } from "@/shared";
import { ZeroSays, type Insight } from "@/features/home/HomeSections";
import { space } from "@/theme/tokens";

export default function ZeroScreen() {
  const navigate = useGo();
  const { shifts, shiftsLoaded, profile } = useUserData();
  const clock = londonClock(new Date()) as { date: string; minutes: number };
  const weekStart = profile?.settings?.weekStart || "Mon";
  const next = nextUpcomingShift(shifts, clock);
  const week = weekSummary(shifts, clock.date, weekStart);
  const unpaid = unpaidSummary(shifts, clock.date);
  const insight = homeInsight({ enriched: shifts, today: clock.date, next, week, unpaid }) as Insight;

  const go = (target: string) => navigate(UNPAID_INSIGHTS.has(insight.id) && target === "work" ? "unpaid" : target);
  // "Ask Zero" means nothing on Zero's own screen while the chat is paused.
  const shown = insight.action?.target === "zero" ? { ...insight, action: null } : insight;

  return (
    <Screen>
      <PageHeader eyebrow="Your money assistant" title="Zero" />
      {!shiftsLoaded ? <Skeleton height={140} /> : <ZeroSays insight={shown} onAction={go} />}
      <Card>
        <View style={styles.stack}>
          <Badge tone="gold">Coming soon</Badge>
          <AppText variant="h3" accessibilityRole="header">A smarter Zero is on the way</AppText>
          <AppText muted>
            {"We're rebuilding Zero as an assistant you can ask about your shifts, pay and tax. Until then, Zero's tip above updates from your own shifts every time you open the app."}
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[2] },
});
