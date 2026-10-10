// Audit S6: once the signed in app is showing, fetch the other screens while
// the browser is idle so the first tap on a tab doesn't wait for a download.
import { useEffect } from "react";
import { prefetchScreens } from "./lazyScreens";

export function usePrefetchScreens() {
  useEffect(() => { prefetchScreens(); }, []);
}
