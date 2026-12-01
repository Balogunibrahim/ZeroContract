// Home (web src/tabs/HomeTab.jsx). Answers three questions straight away:
// what am I working next, how much am I making, is there anything I need to
// know. Every figure comes from the user's shifts via lib/finance/home.js.
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useGo, UNPAID_INSIGHTS } from "@/features/useGo";
import { needsOnboarding, Onboarding } from "@/features/onboarding/Onboarding";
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
  const { shifts, shiftsLoaded, shiftsError, refreshShifts, profile, employers, addEmployer, saveProfile } = useUserData();
  // First run setup, once, for a brand new account (closed for this visit when skipped).
  const [setupClosed, setSetupClosed] = useState(false);
  const showSetup = shiftsLoaded && !setupClosed && needsOnboarding(profile, shifts.length, employers.length);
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
  const navigate = useGo();
  // Zero's unpaid tips open Work on the Unpaid filter.
  const go = (target: string) => navigate(UNPAID_INSIGHTS.has(data.insight.id) && target === "work" ? "unpaid" : target);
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
                <HomeNothingPlanned onAddShift={addShift} onSeePast={() => navigate("work")} />
              )}
              <ThisWeek week={data.week} />
              <MoneyToChase unpaid={data.unpaid} onReview={() => navigate("unpaid")} />
              {data.insight.id !== "no-shifts" ? <ZeroSays insight={data.insight} onAction={go} /> : null}
            </>
          )}
        </View>
      )}
      {showSetup ? (
        <Onboarding profile={profile} addEmployer={addEmployer} saveProfile={saveProfile} onAddShift={addShift} onClose={() => setSetupClosed(true)} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
});
