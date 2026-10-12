// Password recovery route. A reset email link opens the app with
// "type=recovery" in the URL hash; the reset screen shows until the user
// leaves it. Leaving must change React state: rewriting the URL alone does
// not re-render, which left the screen stuck on "Updating…" after a
// successful reset.
import { useCallback, useState } from "react";

/** Does this URL hash come from a password reset link? */
export const isRecoveryHash = (hash) => /(^|[#&])type=recovery(&|$)/.test(String(hash || ""));

export function useRecoveryRoute() {
  const [active, setActive] = useState(() => typeof window !== "undefined" && isRecoveryHash(window.location.hash));
  const leave = useCallback(() => {
    // Drop the recovery tokens from the address bar and history entry.
    window.history.replaceState(null, "", window.location.pathname);
    setActive(false);
  }, []);
  return { active, leave };
}
