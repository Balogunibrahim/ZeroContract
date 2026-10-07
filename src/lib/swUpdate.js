// Applying a new app version (ZC 120). When a new service worker takes
// control, the page reloads to pick up the new files, but never while the
// user is in the middle of something: if a form field or dialog is open, the
// reload waits until the app goes to the background. The very first install
// (no previous controller) doesn't reload at all.

/** True when reloading now could lose what the user is doing. */
export function userIsBusy(doc = globalThis.document) {
  if (!doc) return false;
  const a = doc.activeElement;
  const typing = !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
  const dialogOpen = !!doc.querySelector?.('[role="dialog"], [aria-modal="true"]');
  return typing || dialogOpen;
}

export function createUpdateReloader({ hadController, isBusy = () => userIsBusy(), reload }) {
  let pending = false;
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    reload();
  };
  return {
    /** The new service worker took control. */
    onControllerChange() {
      if (!hadController || done) return; // first install: nothing stale to replace
      if (isBusy()) pending = true;
      else go();
    },
    /** The app went to the background: a safe moment for a waiting reload. */
    onHidden() {
      if (pending) go();
    },
    get pending() { return pending; },
  };
}
