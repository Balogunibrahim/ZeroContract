# ZC 120 PWA audit

Audited 7 October 2026 on the production build (`npm run build`, served with `vite preview`) in Chromium.

## Result

| Area | Before | After |
|---|---|---|
| Installability (Chromium) | Installable | Installable, no installability errors |
| Manifest | name, short name, start URL, scope, standalone, colours, 192 and 512 icons | Adds `id: "/"` and a maskable 512 icon (full bleed background, mark inside the safe zone) |
| iOS home screen icon | Missing (iOS used a screenshot) | `apple-touch-icon.png` 180 × 180 |
| Page caching | The precache handler for `index.html` was registered first, so the network first rule never ran: pages always came from the precache | Pages are network first (3 s timeout) with the precached `index.html` as the offline fallback |
| Offline | App shell from precache | Same; a deep link such as `/money` also opens offline |
| Fonts offline | Not cached; system fonts offline | Google Fonts cached (CSS stale while revalidate, files cache first for a year) |
| Data caching | None | None. Only pages and fonts are cached; nothing from Supabase or the Edge Functions (guarded by tests) |
| Old caches | Cleaned up on update | Same |
| Update | New version took over and the page reloaded immediately, even mid form, and also on the very first install | Reloads straight away only when the user isn't typing or in a dialog; otherwise when the app goes to the background. No reload on first install |
| Stale assets on Vercel | Every unknown path, including a deleted `/assets/index-OLD.js`, was rewritten to the app page, so a stale page got HTML instead of JavaScript and showed a blank screen | Only app routes (no file extension) fall back to the app; a missing file returns 404 |
| HTTP caching on Vercel | Platform defaults | Hashed `/assets/*` cached for a year (immutable); `sw.js`, `registerSW.js`, `push-sw.js`, Workbox, the manifest and `index.html` always revalidated |

## Why stale assets can't be served indefinitely

1. The app checks for a new service worker on open, on focus and whenever it comes back to the foreground.
2. The service worker file is always revalidated, so a deploy is seen on the next check.
3. The new worker takes over at once and deletes the old precache.
4. Pages are fetched from the network first, so an online user gets the current HTML even before the new worker takes over.
5. The page reloads into the new version as soon as it's safe.

## Files

`vite.config.js`, `vercel.json`, `index.html`, `public/apple-touch-icon.png`, `src/main.jsx`, `src/lib/swUpdate.js`. Tests: `tests/client/pwa.test.js`.

## Not covered

1. iOS Safari install (Add to Home Screen) can't be automated here; the manifest, icon and meta tags it uses are in place.
2. The Vercel rewrite and header rules are checked by tests against the same patterns, not against a live Vercel deploy. Check after the next deploy: an unknown `/assets/x.js` should return 404, and `/assets/*` should return `Cache-Control: public, max-age=31536000, immutable`.
