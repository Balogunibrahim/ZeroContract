# ZC 002 Dependency audit

Audited 7 October 2026.

## Runtime (shipped to users)

| Package | Why it's needed |
|---|---|
| `react`, `react-dom` | The UI. One copy of React in the tree. |
| `@supabase/supabase-js` | Sign in, database and Edge Function calls. Created in `src/lib/supabaseClient.js`. |
| `lucide-react` | Icons used across the app (25 files). |

`npm audit --omit=dev`: 0 vulnerabilities, before and after.

## Development only (never shipped)

| Package | Why it's needed |
|---|---|
| `vite`, `@vitejs/plugin-react` | Dev server and production build. |
| `vite-plugin-pwa` | Generates the service worker and manifest (ZC 120). |
| `vitest` | Test runner (`npm test`). |
| `@electric-sql/pglite` | In process Postgres for the database rule tests (`tests/db`). |
| `eslint`, `@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals` | Lint (`eslint.config.js`). |

## Changes

1. **`npm audit fix`** (in range updates of indirect tools): fixed 7 findings in `browserslist`, `postcss`, `nanoid`, `brace-expansion`, `fast-uri`, `source-map-js` and `baseline-browser-mapping`. Lock file only.
2. **`vitest` 3 → 5**: the remaining 3 findings (`tinypool` critical, `vitest` critical, `@vitest/mocker` moderate) are only fixed in vitest 5. All 615 tests pass unchanged. Vitest now uses the project's own Vite instead of a second copy.
3. **Removed `@types/react` and `@types/react-dom`**: the project is JavaScript with no TypeScript config, so nothing used them. Editors still get React types automatically.

Result: `npm audit` reports 0 vulnerabilities (was 10: 2 critical, 6 high, 2 moderate, all in development tools). The production build is byte for byte identical (same file hashes), so users get exactly the same app.

## Edge Functions

The Deno functions in `supabase/functions` import their dependencies by URL with pinned versions: `@supabase/supabase-js@2.45.0`, `stripe@14.21.0` and `unpdf@0.12.1`, all from esm.sh. They are outside `package.json` and unchanged here.

`send-reminders` is now in this repository (audit blocker B1). It imports `npm:web-push@3.6.7` and uses the shared service client pinned to supabase-js 2.45.0. The previously deployed copy, which used the unpinned `jsr:@supabase/supabase-js@2`, is kept only for rollback in `supabase/rollbacks/send-reminders-v8`.
