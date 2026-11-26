import type { ExpoConfig } from "expo/config";

// Zero Contract native app. Identifiers agreed in decision D4.
// Public configuration only: Supabase URL and publishable key come from
// EXPO_PUBLIC_* environment variables (see .env.example). Never put a
// service role key or any other secret in this app.
const BRAND_GREEN = "#0B3D2E";

// EAS project @balooop/zero-contract (linked with `eas init`). Not secrets.
const EAS_OWNER = "balooop";
const EAS_PROJECT_ID = "3b72f229-65cb-4035-b97f-daa03be8fd04";

const config: ExpoConfig = {
  name: "Zero Contract",
  slug: "zero-contract",
  version: "0.1.0",
  scheme: "zerocontract",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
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
  owner: EAS_OWNER,
  extra: { eas: { projectId: EAS_PROJECT_ID } },
};

export default config;
