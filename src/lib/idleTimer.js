// Inactivity timer (ZC 112). Counts only time the app is on screen: going to
// the background pauses it and coming back starts it fresh, so switching apps,
// locking the phone or a frozen background tab never causes a surprise sign
// out. After `idleMs` of on screen inactivity it calls onExpire, with a
// warning `warnMs` before.

export const IDLE_MS = 30 * 60 * 1000;
export const WARN_MS = 60 * 1000;

export function createIdleTimer({ idleMs = IDLE_MS, warnMs = WARN_MS, onWarn, onActive, onExpire, timers = globalThis }) {
  let warnT = null;
  let outT = null;
  let paused = false;
  let warned = false;

  const clear = () => {
    timers.clearTimeout(warnT);
    timers.clearTimeout(outT);
    warnT = outT = null;
  };
  const arm = () => {
    clear();
    if (warned) { warned = false; onActive?.(); }
    if (paused) return;
    warnT = timers.setTimeout(() => { warned = true; onWarn?.(); }, Math.max(0, idleMs - warnMs));
    outT = timers.setTimeout(() => { clear(); onExpire?.(); }, idleMs);
  };

  return {
    /** User did something: start the countdown again. */
    activity: arm,
    /** App went to the background: stop counting. */
    pause() { paused = true; clear(); if (warned) { warned = false; onActive?.(); } },
    /** App is back on screen: start a fresh countdown. */
    resume() { paused = false; arm(); },
    stop() { paused = true; clear(); },
    get running() { return outT !== null; },
  };
}
