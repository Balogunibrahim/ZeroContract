# Zero Contract mobile app

This directory is the home for the native iOS and Android application.

## Product decisions

- Platforms: iOS and Android.
- Runtime: React Native with Expo and TypeScript.
- Navigation: Expo Router.
- Backend: reuse the existing Supabase project and Edge Functions.
- Product design: preserve Zero Contract's existing visual identity and feature behaviour; implement native layouts and interactions rather than embedding the website in a WebView.
- The existing Vite web application remains in place and must not be disrupted by mobile work.

## Existing web application audit

The current application is a React 19 + Vite 8 web app. Its package manifest includes Supabase JS, a PWA plugin, Vitest and browser-oriented dependencies.

Important existing architecture:
- `src/App.jsx` orchestrates authentication and signed-in application state.
- Feature logic is separated into `src/features` (including auth, shifts, profile, billing and money).
- Shared service functions live in `src/services`.
- Finance calculations live in `src/lib/finance`.
- `src/components/layout/AppShell.jsx` defines the existing five destinations: Home, Work, Money, Zero and Profile.
- The web app has an offline/PWA implementation. Native offline behaviour must be reimplemented deliberately; browser service-worker code is not reusable in React Native.

## Brand tokens to preserve

The web source of truth is `src/styles/tokens.css` and `docs/zero-contract-ui-spec.md`.

- Brand green: `#0B3D2E` (web theme colour); supporting palette includes green `#09261f`, `#0e342b`, `#175447`, `#2d7664`.
- Gold accent: `#d8a84e`.
- Cream background: `#f7f5ef`.
- Display typeface: Space Grotesk.
- Body typeface: Inter.
- Preserve light/dark theme semantics, spacing, radii, accessibility contrast and the Zero Contract logo.

## Migration rules

1. Do not copy DOM-dependent React components directly into React Native. Port feature behaviour and domain logic; rebuild UI with native primitives.
2. Reuse pure JavaScript/TypeScript modules where they have no DOM, browser storage, service-worker or web-only dependency.
3. Audit every browser API use (`window`, `document`, `localStorage`, `sessionStorage`, `navigator`, file input, URL/hash routing) and replace it with an appropriate native API.
4. Reuse the existing Supabase project. Configure the mobile client with environment variables and persistent native session storage. Never commit credentials or service-role keys.
5. Preserve database contracts, RLS policies, Edge Function request/response shapes and existing user data.
6. Keep mobile work isolated under `mobile/`; do not change the web build or deployment pipeline as part of mobile setup.
7. Treat payments/subscriptions, OAuth/deep links, push notifications, document uploads and offline shift capture as explicit integration work with platform-specific testing.

## Delivery sequence

1. Foundation: Expo + TypeScript app, app identity, brand tokens, navigation shell, environment configuration and Supabase client.
2. Authentication: sign-in, sign-up, recovery/deep links, session persistence and sign-out.
3. Core workflow: Home, Work/calendar, shift create/edit/details and offline-safe shift capture.
4. Money and travel: earnings, ledger, tax calculations and travel expenses.
5. Zero and account: assistant, profile, privacy, settings and account deletion.
6. Billing and platform services: subscriptions, push notifications, camera/document picker and secure storage.
7. Quality and release: unit tests for shared calculations, device testing on iOS/Android, accessibility, crash reporting, EAS builds and store submission.

## Initial acceptance criteria

- The web app continues to build and deploy unchanged.
- A fresh Expo app starts on iOS and Android.
- The app uses the Zero Contract brand palette and typography.
- A mobile Supabase session persists across app restarts.
- Authentication deep links return users to the correct screen.
- No secrets are committed to Git.
- Core calculations and database behaviour match the web application.
