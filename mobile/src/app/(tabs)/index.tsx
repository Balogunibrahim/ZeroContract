// Home (web src/tabs/HomeTab.jsx). Answers three questions straight away:
// what am I working next, how much am I making, is there anything I need to
// know. Every figure comes from the user's shifts via lib/finance/home.js.
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { Plus } from "lucide-react-native";
import { Button, ErrorState, PageHeader, Screen } from "@/components/ui";
import { useUserData } from "@/data/DataProvider";
import { formatLongDate, greetingFor, homeInsight, londonClock, nextUpcomingShift, unpaidSummary, weekSummary } from "@/shared";
import {
  HomeFirstShift,
  HomeLoading,
  HomeNothingPlanned,
  HomeRefreshError,
  MoneyToChase,
  NextShiftCard,
  ThisWeek,
  ZeroSays,
  type Clock,
  type Insight,
  type Unpaid,
  type Week,
} from "@/features/home/HomeSections";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

// Where Zero's suggestions and the Home buttons lead. Adding and viewing
// shifts live on Work (see go below).
const ROUTES: Record<string, Href> = {
  work: "/work",
  money: "/money",
  travel: "/work",
  zero: "/zero",
};

/** London time, updated every minute so "In progress" and the greeting stay right. */
function useClock(): Clock {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  return londonClock(now) as Clock;
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { shifts, shiftsLoaded, shiftsError, refreshShifts, profile } = useUserData();
  const clock = useClock();
  const today = clock.date;
  const weekStart = profile?.settings?.weekStart || "Mon";
  const [retrying, setRetrying] = useState(false);

  const data = useMemo(() => {
    const c = { date: today, minutes: clock.minutes };
    const next = nextUpcomingShift(shifts, c);
    const week = weekSummary(shifts, today, weekStart) as Week;
    const unpaid = unpaidSummary(shifts, today) as Unpaid;
    const insight = homeInsight({ enriched: shifts, today, next, week, unpaid }) as Insight;
    return { next, week, unpaid, insight };
  }, [shifts, today, clock.minutes, weekStart]);

  // A fresh stamp each time, so Work opens the form for every tap.
  const go = (target: string) =>
    target === "addShift" ? router.navigate({ pathname: "/work", params: { add: String(Date.now()) } }) : router.navigate(ROUTES[target] ?? "/work");
  const addShift = () => go("addShift");
  const retry = async () => {
    setRetrying(true);
    await refreshShifts();
    setRetrying(false);
  };

  const firstName = profile?.first_name || "";
  const status = shiftsLoaded ? "ready" : shiftsError ? "error" : "loading";

  return (
    <Screen refreshControl={<RefreshControl refreshing={retrying} onRefresh={retry} tintColor={colors.accentText} colors={[colors.accentText]} />}>
      <PageHeader eyebrow={formatLongDate(today)} title={`${greetingFor(clock.minutes)}${firstName ? `, ${firstName}` : ""}`} />
      {status === "loading" ? (
        <HomeLoading onAddShift={addShift} />
      ) : status === "error" ? (
        <ErrorState
          title="Couldn't load your shifts"
          description="Something went wrong while loading. Your shifts are safe; try again in a moment."
          retrying={retrying}
          onRetry={retry}
        />
      ) : (
        <View style={styles.page}>
          {shiftsError ? <HomeRefreshError retrying={retrying} onRetry={retry} /> : null}
          {shifts.length === 0 ? (
            <HomeFirstShift onAddShift={addShift} />
          ) : (
            <>
              {data.next ? (
                <>
                  <NextShiftCard shift={data.next} clock={clock} onView={() => router.navigate({ pathname: "/work", params: { shift: data.next!.id } })} />
                  <Button block size="lg" raised iconLeft={<Plus size={20} color={colors.onAccent} />} onPress={addShift}>
                    Add shift
                  </Button>
                </>
              ) : (
                <HomeNothingPlanned onAddShift={addShift} onSeePast={() => go("work")} />
              )}
              <ThisWeek week={data.week} />
              <MoneyToChase unpaid={data.unpaid} onReview={() => go("work")} />
              {data.insight.id !== "no-shifts" ? <ZeroSays insight={data.insight} onAction={go} /> : null}
            </>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
});
