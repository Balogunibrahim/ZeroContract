// Auth messages, word for word from the web app (AuthScreen.jsx,
// ResetPassword.jsx), so both apps say the same thing.
import { AUTH_MESSAGES, loginErrorMessage } from "@/shared";

type ErrorLike = { message?: unknown; status?: unknown; code?: unknown } | null | undefined;
const msg = (err: unknown) => String((err as ErrorLike)?.message ?? "").toLowerCase();

/** Log in: one message for an unknown email or a wrong password (audit S2). */
export function signInMessage(err: unknown): string {
  const m = msg(err);
  if (m.includes("invalid login") || m.includes("invalid credentials")) return AUTH_MESSAGES.loginInvalid;
  if (m.includes("email not confirmed")) return "You haven't confirmed your email yet. Check your inbox for a confirmation link.";
  return loginErrorMessage(err);
}

/** Resend confirmation email (Supabase rate limits resends). */
export function resendErrorMessage(err: unknown): string {
  const e = err as ErrorLike;
  const status = Number(e?.status) || 0;
  const code = String(e?.code ?? "").toLowerCase();
  if (status === 429 || code.includes("rate_limit")) return "Too many emails requested. Please wait a few minutes, then try again.";
  return "Couldn't send the email. Check your connection and try again.";
}

export const RESET_REQUEST = {
  failed: "Something went wrong. Please try again in a few minutes.",
  sent: "If that email has an account, a reset link is on its way. Check your inbox and spam folder.",
};

export const RESEND_SENT = "If a sign up is waiting for confirmation, we've sent another link.";

/** App only: what an email link screen says when it can't finish. */
export const LINK_MESSAGES = {
  confirmExpired: "This confirmation link has expired or has already been used. Log in, or create your account again to get a new link.",
  // The email was confirmed by Supabase before it redirected, even if this
  // install can't finish signing in (link opened on another device, or the
  // app was reinstalled).
  confirmedLogIn: "Your email is confirmed. Log in with your email and password.",
  resetExpired: AUTH_MESSAGES.resetLinkExpired,
  resetOtherDevice: "Open the reset link on the phone you asked for it on, or ask for a new link here.",
};
