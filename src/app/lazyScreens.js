// Audit S6: screens that aren't needed for the first render load on demand,
// so the first download is smaller. Home, the add shift form and the auth
// screens stay in the main bundle; offline shift creation is unaffected and
// the service worker precaches every chunk for offline use.
import { lazy } from "react";

const RELOAD_KEY = "zc_chunk_reload_at";

/**
 * Import a chunk. If it fails because this page is older than the current
 * deploy (its chunk file is gone), reload once to pick up the new version.
 * A second failure within a minute is left to the screen's error boundary,
 * which offers Retry, so it can never loop.
 */
export function loadChunk(importer, { storage = globalThis.sessionStorage, reload = () => globalThis.location.reload(), online = () => globalThis.navigator?.onLine !== false, now = () => Date.now() } = {}) {
  return importer().catch((err) => {
    let last = 0;
    try { last = Number(storage?.getItem(RELOAD_KEY)) || 0; } catch { /* storage blocked */ }
    if (online() && now() - last > 60_000) {
      try { storage?.setItem(RELOAD_KEY, String(now())); } catch { /* storage blocked */ }
      reload();
      return new Promise(() => {}); // the page is reloading
    }
    throw err;
  });
}

const importers = {
  PlannerTab: () => import("../tabs/PlannerTab"),
  ZeroTab: () => import("../tabs/ZeroTab"),
  MoneyTab: () => import("../tabs/MoneyTab"),
  TravelTab: () => import("../tabs/TravelTab"),
  ProfileTab: () => import("../tabs/ProfileTab"),
  PrivacyPolicy: () => import("../components/PrivacyPolicy"),
  Paywall: () => import("../components/Paywall"),
  ShiftTimesheet: () => import("../components/work/ShiftTimesheet"),
  ResetPassword: () => import("../components/ResetPassword"),
};

export const PlannerTab = lazy(() => loadChunk(importers.PlannerTab));
export const ZeroTab = lazy(() => loadChunk(importers.ZeroTab));
export const MoneyTab = lazy(() => loadChunk(importers.MoneyTab));
export const TravelTab = lazy(() => loadChunk(importers.TravelTab));
export const ProfileTab = lazy(() => loadChunk(importers.ProfileTab));
export const PrivacyPolicy = lazy(() => loadChunk(importers.PrivacyPolicy));
export const Paywall = lazy(() => loadChunk(importers.Paywall));
export const ShiftTimesheet = lazy(() => loadChunk(importers.ShiftTimesheet));
export const ResetPassword = lazy(() => loadChunk(importers.ResetPassword));

/** Fetch the signed in screens while the browser is idle, so the first tap on a tab is instant. */
export function prefetchScreens(win = globalThis) {
  const run = () => {
    for (const name of ["MoneyTab", "PlannerTab", "ProfileTab", "ZeroTab", "TravelTab", "ShiftTimesheet", "Paywall"]) {
      importers[name]().catch(() => { /* loaded on demand instead */ });
    }
  };
  if (typeof win.requestIdleCallback === "function") win.requestIdleCallback(run, { timeout: 4000 });
  else win.setTimeout?.(run, 1500);
}

export const SCREEN_CHUNKS = Object.keys(importers);
