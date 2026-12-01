// Must run before any shared web code formats dates (Hermes on iOS).
import "@/lib/intlPolyfill";
import { useEffect } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { ToastProvider } from "@/components/ui";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import { homeFor } from "@/auth/routing";

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Which screens exist depends on the session (Stack.Protected), so sign in,
 * sign out and expiry move the user without any screen navigating itself:
 *   signed out          -> (auth): log in, sign up, reset request, check email
 *   signed in           -> (tabs): the app
 *   reset link session  -> reset-password, until a new password is set
 * auth-callback (email links) and privacy are always reachable.
 */
export function RootStack() {
  const { scheme, colors } = useTheme();
  const { ready, session, recovering } = useAuth();

  // Keep the splash screen up until the saved session has been read, so a
  // signed in user never sees the log in screen flash first.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  const signedIn = !!session;
  const home = homeFor({ signedIn, recovering });
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={signedIn && !recovering} redirectTo={home}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo={home}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && recovering} redirectTo={home}>
          <Stack.Screen name="reset-password" />
        </Stack.Protected>
        <Stack.Screen name="auth-callback" />
        <Stack.Screen
          name="privacy"
          options={{ presentation: "modal", headerShown: true, title: "Privacy Policy", headerTintColor: colors.accentText, headerStyle: { backgroundColor: colors.surface } }}
        />
        <Stack.Screen name="design-system" options={{ headerShown: true, title: "Preview", headerTintColor: colors.accentText, headerStyle: { backgroundColor: colors.surface } }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // A font failure falls back to system fonts rather than blocking the app.
  if (!loaded && !error) return null;

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <RootStack />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
