# Zero Contract mobile app

Native iOS and Android app for Zero Contract, built with Expo (SDK 58), React Native, TypeScript (strict) and Expo Router. It uses the same Supabase project, tables, RLS policies and Edge Functions as the web app, and reuses the web app's business logic rather than copying it. It is not a WebView.

The web app (Vite, repository root) is unaffected: it builds, tests and deploys exactly as before. The only web file touched is `eslint.config.js`, which now ignores `mobile/`.

Audit, risks and decisions: [docs/migration-assessment.md](docs/migration-assessment.md).

## Run it

1. Install Node 22 or later.
2. `cd mobile`
3. `npm ci`
4. Copy `.env.example` to `.env` and fill in the Supabase URL and publishable key (Supabase: Project Settings, API). Never use the secret or service role key; the app refuses to start with one.
5. `npm start`, then press `i` (iOS simulator), `a` (Android emulator), or scan the QR code with Expo Go.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Start the Expo dev server |
| `npm test` | Jest tests (jest-expo) |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint with the Expo config |
| `npm run check` | Typecheck, lint and tests together |

## Environment variables

| Name | Purpose |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (public by design; protected by RLS) |

`EXPO_PUBLIC_*` values are built into the app, so only public values may go here. For EAS builds, set them as EAS environment variables for the `development`, `preview` and `production` environments.

## Structure

```
mobile/
  app.config.ts          name, identifiers (io.zerocontract.app), scheme (zerocontract), splash, plugins
  eas.json               development, preview and production build profiles
  metro.config.js        lets the app import shared logic from ../src
  assets/                icon, Android adaptive icon, splash (from the web logo)
  src/app/               Expo Router routes: (tabs)/ Home, Work, Money, Zero, Profile
  src/components/        shared UI (AppText, Screen, ...)
  src/lib/               Supabase client, secure session storage, env
  src/shared/index.ts    the only door to the web app's logic (see below)
  src/theme/             tokens mirrored from src/styles/tokens.css, theme provider
  tests/                 Jest tests
```

## Design system

`src/components/ui` mirrors the web app's `src/components/ui`, so each web screen ports one to one. Import everything from `@/components/ui`.

| Group | Components |
|---|---|
| Text | `AppText` (display, h1 to h3, body, small, micro, label), `Eyebrow`, `PageHeader`, `SectionHeader` |
| Actions | `Button` (primary, secondary, outline, tertiary, danger, onHero; sm, md, lg; loading), `IconButton`, `Chip` |
| Surfaces | `Card` (default, tint, hero, plain), `StatCard`, `ListRow`, `Screen` |
| Labels | `Badge`, `StatusChip` (every status has an icon and words) |
| Forms | `Field`, `Input`, `MoneyInput`, `Textarea`, `Select` (opens a sheet) |
| Money | `MoneyDisplay` (web formatter, estimate label, whole pounds), `Metric` |
| Feedback | `Skeleton`, `Spinner`, `LoadingScreen`, `LoadingBlock`, `EmptyState`, `ErrorState`, `OfflineBanner`, `Toast`, `ToastProvider` |
| Overlays | `Modal`, `Sheet` |

Rules carried over from the web spec: 44pt minimum touch targets, 16pt inputs, colour never the only signal, estimates always labelled, light and dark themes (the web app has an appearance setting), reduced motion respected by skeletons. Native date and time pickers come with the shift form in Phase 5.

Preview every component in a development build at `zerocontract://design-system` (redirects home in production builds).

## Shared business logic

Finance formulas, validation, formatting and auth helpers come from the web app's `src/` through `src/shared/index.ts`, so mobile and web calculations cannot drift apart. Rules:

1. Import web logic only through `src/shared/index.ts`, never directly.
2. Only modules with no DOM, browser storage, service worker or React imports may be shared. `tests/shared.test.ts` enforces this for every module the bridge reaches.
3. Changing a shared module changes both apps: run the web tests and `npm run check` here.

## Security

1. The Supabase session is stored in the iOS Keychain and Android Keystore (`expo-secure-store`), split into chunks because a session is larger than one SecureStore value.
2. No secrets in the app or in Git: `.env` is ignored, and `src/lib/env.ts` rejects secret and service role keys.
3. All data access goes through RLS with the signed in user's token, exactly as on the web.

## Status (26 Nov 2026)

| Area | State |
|---|---|
| Phase 1 audit and decisions | Done |
| Phase 2 foundation: Expo app, TypeScript strict, Router with five tabs, brand tokens, fonts, icon and splash, secure Supabase client, env, EAS profiles | Done; tested as listed below |
| Phase 3 design system | Done (26 Nov 2026); awaiting review |
| Phase 4 authentication | Not started; needs the Supabase Auth redirect URLs (decision D3) |
| Phase 5 Home, Work, Money, Zero, Profile | Not started; each tab shows an "In development" card with no figures |
| Phase 6 native capabilities (offline queue, push, share, documents) | Not started |
| Phase 8 store builds | Not started; needs the owner's Apple and Google developer accounts |

### Verified

1. `npm run typecheck`, `npm run lint`: pass.
2. `npm test`: 8 suites, 61 tests pass (tokens match the web CSS, no purple in the palette, secure storage, env, shared logic, tab navigation, every design system component, the preview in both themes).
3. `npx expo export --platform android --platform ios`: both Hermes bundles build, including the shared web logic.
4. Web app with `mobile/` present: web lint and build pass.
5. Design system previewed through Expo's web target in light and dark mode (browser render, close to but not identical to iOS and Android).

### Not verified yet

1. Running on a real device, simulator or emulator (none available in the build environment).
2. Two `expo-doctor` checks that need the Expo API (18 of 20 pass offline).
3. EAS cloud builds.
