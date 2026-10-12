// Password recovery route. A reset email link opens the app with
// "type=recovery" in the URL hash; the reset screen shows until the user
// leaves it. Leaving must change React state: rewriting the URL alone does
// not re-render, which left the screen stuck on "Updating…" after a
// successful reset.
//
// When Supabase rejects the link (expired, already used, or replaced by a
// newer email) it still redirects to /reset-password, but with an error in
// the URL instead of type=recovery. That opens the reset screen too, in its
// "link expired" state, rather than silently showing the normal app.
import { useCallback, useState } from "react";

export const RESET_PATH = "/reset-password";

/** Does this URL hash come from a password reset link? */
export const isRecoveryHash = (hash) => /(^|[#&])type=recovery(&|$)/.test(String(hash || ""));

/** Did Supabase send the reset link back with an error (e.g. otp_expired)? */
export const isFailedRecoveryLink = (pathname, hash, search) =>
  String(pathname || "").replace(/\/+$/, "") === RESET_PATH &&
  /(^|[#?&])error(_code)?=/.test(`${hash || ""}&${search || ""}`);

export function useRecoveryRoute() {
  const [state, setState] = useState(() => {
    if (typeof window === "undefined") return { active: false, linkFailed: false };
    const { pathname, hash, search } = window.location;
    const linkFailed = !isRecoveryHash(hash) && isFailedRecoveryLink(pathname, hash, search);
    return { active: isRecoveryHash(hash) || linkFailed, linkFailed };
  });
  const leave = useCallback(() => {
    // Drop the recovery tokens or error details from the address bar and history entry.
    window.history.replaceState(null, "", window.location.pathname);
    setState({ active: false, linkFailed: false });
  }, []);
  return { active: state.active, linkFailed: state.linkFailed, leave };
}
