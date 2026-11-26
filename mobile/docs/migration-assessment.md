# Zero Contract mobile: migration assessment

Audited against `main` at `0294d34` (26 Nov 2026). Status: Phase 1 complete, awaiting decisions D1 to D5 before Phase 2.

## 1. Current architecture

| Layer | What exists | Notes |
|---|---|---|
| App | React 19, Vite 8, PWA (vite-plugin-pwa), plain JavaScript | No TypeScript, no router library; `src/app/navigation.js` switches tabs in state |
| Shell | `src/components/layout/AppShell.jsx` | Five destinations: Home, Work, Money, Zero, Profile; bottom bar on mobile, sidebar on desktop |
| Screens | `src/tabs/*` (Home, Planner, Calendar, Money, Travel, Zero, Profile) and `src/components/*` | Largest: ProfileTab 711 lines, AddShiftForm 512, MoneyTab 425, PayslipChecker 397 |
| Domain logic | `src/lib/finance/*` (15 modules), `src/lib/*` helpers | Pure JavaScript, no DOM, no React |
| Data access | `src/services/{auth,profile,shift}Service.js` | Take the Supabase client as a parameter, so they work with any client |
| Hooks | `src/features/{auth,shifts,profile,money,billing}` | Use React; some use browser APIs (listed in section 4) |
| Backend | Supabase project `jsvpkkvlnixehpixkkhs` | Tables: profiles, shifts, push_subscriptions, subscriptions, zero_usage, privacy_consents; all with RLS |
| Edge Functions | zero, parse-payslip, create-checkout, billing-portal, stripe-webhook, delete-account, send-reminders | Called with the user's JWT, except stripe-webhook |
| External APIs | Google Maps JavaScript API (travel distance and postcode address lookup) | Maps key is a browser key in `src/utils/mapsUtils.js`; Open-Meteo appears only in the unused `WeatherCard.jsx` |
| Tests | Vitest, 82 files, 1,284 tests; PGlite database tests | Finance logic is heavily covered |

## 2. Existing functionality

| Destination | Features found in code |
|---|---|
| Auth | Email and password sign in and sign up (first name, tax region, privacy consent), email confirmation, password reset, idle sign out, intro splash. Google and Apple buttons hidden (`SHOW_SOCIAL_SIGN_IN = false`) because the providers are not enabled |
| Home | Welcome card, what you've earned, next shift, Zero says insight, pending offline shifts, loading, first shift, nothing planned and error states. `LagStrip.jsx` and `WeatherCard.jsx` exist but are not used anywhere, so they are not ported |
| Work | Planner and calendar, add and edit shift (validation, defaults, overlap checks), shift details, pending offline shifts, timesheet view and export, travel costs (postcode lookup, Maps distance), shift comparison |
| Money | Ledger, PAYE estimate (tax, NI, student loan, pension), employer tax settings per employer with dated versions, payslip checker (PDF upload, parse, discrepancy), pay runs |
| Zero | AI assistant via the `zero` function, free tier question limit (`zero_usage`), Zero+ unlock |
| Profile | Profile fields, appearance (light, dark, system), notifications toggle (web push), privacy policy, billing (Stripe checkout and portal), account deletion |

## 3. What can be reused as is

Pure modules with no browser or React dependency, importable by the mobile app:

1. `src/lib/finance/*` (all 15 modules: paye, tax, taxCode, taxRegions, employerTax, money, shifts, breakdown, discrepancy, home, payslip, timesheet, travel, work, dates)
2. `src/lib/`: shiftValidation, shiftDefaults, tax, payruns, format, currency, postcode, workplaces, authErrors, functionErrors, payslipMessage, employerTaxDisplay, zeroContext, zeroLocal, zeroLanding, ids, offline/overlap
3. `src/services/*`: profile and shift services unchanged; auth service except `clearLocalUserData`, which defaults to browser storage but already accepts storage as a parameter
4. `src/features/shifts/{offlineShifts,shiftData,pendingAsShift}.js` and `src/features/auth/authStore.js`
5. React only hooks usable in React Native: `useShiftEditor`, `useLedger`, `useAuth`

Because the finance formulas are reused, not rewritten, mobile and web calculations cannot drift apart.

## 4. Needs a native implementation

| Web code | Browser dependency | Native replacement |
|---|---|---|
| All screens and components | DOM, CSS, lucide-react | React Native primitives, Expo Router, `lucide-react-native` |
| `src/lib/supabaseClient.js` | Hard coded URL and key, browser session storage | `EXPO_PUBLIC_*` env vars, session in `expo-secure-store` (with AsyncStorage for large values) |
| `src/lib/offline/pendingShifts.js` | IndexedDB | Same queue logic over SQLite (`expo-sqlite`) or AsyncStorage |
| `useShiftData` | `navigator.onLine`, `online` and `visibilitychange` events | `@react-native-community/netinfo` and `AppState` |
| `useProfile` | `sessionStorage` for a pending profile | AsyncStorage |
| `useAppearance` | `matchMedia` | `useColorScheme` |
| `useIdleSignOut` | DOM activity events | `AppState` background and foreground timing |
| `useRecoveryRoute`, reset flow | URL hash routing | Deep link handling (see D3) |
| `useBilling`, `Paywall` | Redirect to Stripe, `?checkout=success` | See D2 |
| `src/utils/pushNotifications.js` | Web Push (service worker, VAPID) | Expo Notifications (see D5) |
| `src/lib/payslipUpload.js` | File input, FileReader | `expo-document-picker` and `expo-file-system`, same base64 body for `parse-payslip` |
| `src/lib/timesheetDocument.js` | DOM document building, print | `expo-print` and `expo-sharing` |
| `src/utils/mapsUtils.js` | Maps JavaScript API script tag | Same Google APIs over HTTP, or `react-native-maps`; needs a key restricted to the app (see risks) |
| `src/lib/swUpdate.js` | Service worker | Not needed; EAS Update can replace it later |

## 5. Backend dependencies

1. Same Supabase project and publishable key. No service role key in the app.
2. RLS already scopes `profiles` and `shifts` to `auth.uid()`; the mobile app uses the same queries through the shared services.
3. Edge Functions are called with the user's JWT exactly as on web; request and response shapes stay the same.
4. Signup must send the same metadata as web (`first_name`, `tax_region`, `privacy_consent: true`, `privacy_policy_version: "2026-10"`), otherwise the D6 consent check refuses the account.
5. Changes that would touch production and need approval first: Auth redirect URLs (D3), a native push token table and `send-reminders` changes (D5), any billing change (D2).

## 6. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| App Store and Play rules on digital subscriptions | Selling Zero+ through Stripe inside the app can get the app rejected | D2 |
| Shared code coupling | A web refactor of `src/lib` could break mobile | Guard test that the shared modules stay free of DOM and React; mobile CI runs the shared finance tests too |
| Auth links open the website | Confirmation and reset happen in the browser in v1 | D3; deep links later with approval |
| Google Maps key | The web key is restricted by website; native needs its own restricted key | Owner creates iOS and Android restricted keys in Google Cloud |
| Push notifications | Web push subscriptions do not reach native apps | D5; separate approved backend phase |
| Offline conflicts | Queued shifts can overlap saved ones | Reuse the existing overlap rules: never overwrite saved shifts, flag conflicts for the user |
| No macOS or devices here | iOS builds and device tests cannot run in this environment | EAS cloud builds; owner runs device checks with Expo Go or development builds |

## 7. Proposed mobile architecture

```
mobile/
  app/                      Expo Router routes
    (auth)/                 welcome, sign-in, sign-up, check-email
    (tabs)/                 home, work, money, zero, profile (bottom tabs)
    shift/                  add, [id] (modal stack)
    _layout.tsx             fonts, theme, session gate
  src/
    components/             Button, Card, Input, Screen, EmptyState, ErrorState, Skeleton
    features/               auth, shifts, money, zero, profile (screens' logic and hooks)
    lib/                    supabase client, storage adapters, shared code bridge
    theme/                  tokens mirrored from src/styles/tokens.css
    types/                  types for shared JS modules and database rows
  assets/                   icon, splash, fonts
  tests/                    Jest (jest-expo) and React Native Testing Library
  app.config.ts             identifiers, scheme, env
  eas.json                  development, preview, production profiles
```

TypeScript strict. Shared logic is imported from `../src` via Metro `watchFolders` (D1), with `.d.ts` declarations for the shared modules.

## 8. Phase plan

| Phase | Output | Needs approval |
|---|---|---|
| 2 Foundation | Expo app, TypeScript strict, Router, tokens, fonts, Supabase client, env docs | D1, D4 |
| 3 Design system | Components matching the web tokens, light and dark | None |
| 4 Auth | Sign in, sign up with consent, sign out, persisted session, reset via web | D3 |
| 5 Screens | Home, Work, Money, Zero, Profile on real data | D2 for Zero+ |
| 6 Native | Offline queue, NetInfo, haptics, share, document picker, print | D5 for push |
| 7 Testing | Unit and component tests, shared finance parity tests, typecheck, lint | None |
| 8 Builds | EAS profiles, icons, splash, identifiers | Owner's Apple and Google accounts |

## 9. Files to create or modify

Phase 2 creates only files under `mobile/`. It changes no web file, no workflow and no database. Later phases may add one web side guard test (`tests/release/sharedModules.test.js`) to protect the shared modules; it changes no web behaviour.

## 10. Decisions needed

| ID | Decision | Recommendation |
|---|---|---|
| D1 | How mobile reuses web logic | Import the pure modules from `../src` (no copies, no web refactor now) |
| D2 | Zero+ purchases in the app | v1 shows Zero+ status from the server only, with no purchase or upgrade link; in app purchase is a later, separate project |
| D3 | Auth email links | v1 keeps confirmation and reset on the website, so no Auth settings change; app deep links later with approval |
| D4 | App identifiers | `io.zerocontract.app` for iOS bundle and Android package, URL scheme `zerocontract` |
| D5 | Push notifications | Defer to Phase 6 with its own migration and `send-reminders` change, each approved separately |
