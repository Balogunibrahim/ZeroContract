import { useEffect } from "react";
import { Stack, Redirect, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { ToastProvider, LoadingScreen } from "@/components/ui";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootStack() {
  const { scheme, colors } = useTheme();
  const { session, loading } = useAuth();
  const segments = useSegments();
  const inAuth = segments[0] === "(auth)";
  const isReset = inAuth && segments[1] === "reset-password";
  if (loading) return <LoadingScreen />;
  if (session && inAuth && !isReset) return <Redirect href="/(tabs)" />;
  if (!session && !inAuth) return <Redirect href="/(auth)/sign-in" />;
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="design-system" options={{ headerShown: true, title: "Preview", headerTintColor: colors.accentText, headerStyle: { backgroundColor: colors.surface } }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider><RootStack /></AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
