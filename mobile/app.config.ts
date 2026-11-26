import type { ExpoConfig } from "expo/config";

// Zero Contract native app. Identifiers agreed in decision D4.
// Public configuration only: Supabase URL and publishable key come from
// EXPO_PUBLIC_* environment variables (see .env.example). Never put a
// service role key or any other secret in this app.
const BRAND_GREEN = "#0B3D2E";

// Set once by the owner after `eas init` (it prints the project ID; the
// dynamic app.config.ts can't be edited by the CLI). Not a secret.
const EAS_PROJECT_ID: string | undefined = undefined;
const CREAM = "#F7F5EF";

const config: ExpoConfig = {
  name: "Zero Contract",
  slug: "zero-contract",
  version: "0.1.0",
  scheme: "zerocontract",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: CREAM,
  ios: {
    bundleIdentifier: "io.zerocontract.app",
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: "io.zerocontract.app",
    adaptiveIcon: {
      backgroundColor: BRAND_GREEN,
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
  },
  web: { favicon: "./assets/favicon.png" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-font",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 160,
        resizeMode: "contain",
        backgroundColor: BRAND_GREEN,
        dark: { image: "./assets/splash-icon.png", backgroundColor: "#0B1411" },
      },
    ],
  ],
  experiments: { typedRoutes: true },
  ...(EAS_PROJECT_ID ? { extra: { eas: { projectId: EAS_PROJECT_ID } } } : {}),
};

export default config;
