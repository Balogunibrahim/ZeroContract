# Development builds

A development build is the Zero Contract app with Expo's developer tools inside. It loads the JavaScript from `npx expo start` on your computer, so code changes appear without a new build. A new build is only needed when native settings or native packages change.

## Accounts

| Account | Needed for | Cost |
|---|---|---|
| Expo (expo.dev) | Running EAS builds | Free plan is enough (queued builds) |
| Apple Developer Program | Installing on a physical iPhone (device registration and signing) | Paid yearly membership. A free Apple ID can't install EAS internal builds |
| Google Play Developer | Not needed for development builds: the Android build is an APK you install directly | Not needed now |

## Configuration

| Setting | Value | Where |
|---|---|---|
| iOS bundle identifier | `io.zerocontract.app` | `app.config.ts` |
| Android package | `io.zerocontract.app` | `app.config.ts` |
| URL scheme | `zerocontract` | `app.config.ts` |
| Development profile | development client, internal distribution, Android APK, iOS device | `eas.json` |
| Supabase URL and publishable key | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `mobile/.env` on your computer (never committed) |

In a development build the JavaScript, including the `EXPO_PUBLIC_*` values, comes from your computer's dev server, so `mobile/.env` is all the configuration it needs. Preview and production builds embed their JavaScript, so they will need the same two values as EAS environment variables later. Only the publishable key ever goes in the app: never the secret or service role key.
