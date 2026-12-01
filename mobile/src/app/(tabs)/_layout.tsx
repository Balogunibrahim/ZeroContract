import { Tabs } from "expo-router";
import { Text, type ColorValue } from "react-native";
import { CalendarDays, Home, UserRound, Wallet } from "lucide-react-native";
import { fonts, touch } from "@/theme/tokens";
import type { ReactNode } from "react";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { useAuth } from "@/auth/AuthProvider";
import { DataProvider, useUserData } from "@/data/DataProvider";

// The same five destinations, in the same order, as the web AppShell.
// Tab tint colours are always strings from the theme.
const tint = (c: ColorValue): string => (typeof c === "string" ? c : "");

function ZeroMark({ color }: { color: string }) {
  return <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 24, color }}>Z</Text>;
}

export default function TabsLayout() {
  const { supabase, session } = useAuth();
  // The guard in the root layout only shows the tabs when signed in.
  if (!session) return null;
  return (
    <DataProvider supabase={supabase} user={session.user}>
      <SavedTheme>
        <TabBar />
      </SavedTheme>
    </DataProvider>
  );
}

/** Applies the appearance saved in Profile (light, dark or follow the phone). */
function SavedTheme({ children }: { children: ReactNode }) {
  const { profile } = useUserData();
  const saved = profile?.settings?.theme;
  const forced = saved === "light" || saved === "dark" ? saved : undefined;
  return (
    <ThemeProvider scheme={forced}>
      {/* Status bar text that stays readable on the chosen background. */}
      {forced ? <StatusBar style={forced === "dark" ? "light" : "dark"} /> : null}
      {children}
    </ThemeProvider>
  );
}

function TabBar() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: touch + 16 },
        tabBarLabelStyle: { fontFamily: fonts.bodySemibold, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color }) => <Home size={21} color={tint(color)} /> }} />
      <Tabs.Screen name="work" options={{ title: "Work", tabBarIcon: ({ color }) => <CalendarDays size={21} color={tint(color)} /> }} />
      <Tabs.Screen name="money" options={{ title: "Money", tabBarIcon: ({ color }) => <Wallet size={21} color={tint(color)} /> }} />
      <Tabs.Screen name="zero" options={{ title: "Zero", tabBarIcon: ({ color }) => <ZeroMark color={tint(color)} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color }) => <UserRound size={21} color={tint(color)} /> }} />
      {/* Reached from Profile, not shown in the tab bar. */}
      <Tabs.Screen name="account" options={{ href: null }} />
    </Tabs>
  );
}
