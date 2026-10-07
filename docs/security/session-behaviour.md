# ZC 112 Session behaviour

Reviewed 7 October 2026.

## Before

1. **Background sign out.** Leaving the app in the background for 5 minutes (switching apps, locking the phone) signed you out. Mobile browsers freeze background timers, so this often fired the moment you came back.
2. **Idle sign out.** 30 minutes without a tap or key press signed you out, with a 1 minute warning. The countdown kept running in the background.
3. **Every device.** Both used `supabase.auth.signOut()`, whose default scope is `global`, so going idle on your phone also signed you out on your laptop.

## Now

| Situation | Behaviour |
|---|---|
| App in the background (any length of time) | Stays signed in. The idle count is paused. |
| Coming back to the app | A fresh 30 minute idle count starts. No sign out on return. |
| 30 minutes on screen with no activity | Warning at 29 minutes, then sign out of this device only (`scope: "local"`). |
| "Sign out now" on the warning | This device only. |
| "Sign out" in Settings ("Sign out of this device") | This device only. |
| "Sign out everywhere" in Settings | Separate action with a confirmation. Ends every session for the user (`scope: "global"`); other devices lose access when their current sign in token expires. Needs a connection; on failure nothing is signed out and the dialog says so. |
| Session refresh | Unchanged: Supabase keeps the session and refreshes it automatically. |

Logic: `src/lib/idleTimer.js` and `src/services/authService.js` (every sign out passes its scope explicitly; no code relies on the global default), wired in `src/App.jsx` and `src/tabs/ProfileTab.jsx`. Tests: `tests/client/idleTimer.test.js`, `tests/client/signOut.test.jsx`.

## Reauthentication for sensitive actions

| Action | Protection today |
|---|---|
| Change password | Only through the emailed reset link, which proves the user controls the email. |
| Change email | Not available in the app. |
| Delete account | Not available in the app. |
| Manage or cancel Zero+ | `billing-portal` checks the session on the server and only opens the caller's own Stripe customer (ZC 101). Stripe handles payment method changes. |
| Payslips, Zero | Signed in session, Zero+ checked on the server. |

No current action needs an extra password prompt. Rule for future work: an in app password change, email change or account deletion must call `supabase.auth.reauthenticate()` (or ask for the current password) before going ahead.

Dashboard settings to confirm (Authentication settings, not visible from code):

1. Secure password change: on, so a password change needs a recent sign in.
2. Secure email change: on, so both addresses must confirm.
3. Session time box or inactivity timeout: off, unless a hard limit is wanted on top of the in app idle sign out.
