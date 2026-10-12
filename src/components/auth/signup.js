// Sign up form rules (client side only; Supabase enforces the real password
// policy). The minimum length matches the existing rule: 8 characters.
import { AUTH_MESSAGES } from "../../lib/authErrors";

export const MIN_PASSWORD = 8;
/** Seconds between confirmation email resends (Supabase also rate limits). */
export const RESEND_COOLDOWN = 60;

/** Field errors for the sign up form; an empty object means it can be sent. */
export function validateSignup({ firstName, email, password, confirm, consent }) {
  const e = {};
  if (!firstName.trim()) e.firstName = "Enter your first name.";
  if (!email.trim()) e.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = AUTH_MESSAGES.invalidEmail;
  if (password.length < MIN_PASSWORD) e.password = AUTH_MESSAGES.weakPassword;
  if (!confirm) e.confirm = "Enter your password again.";
  else if (password !== confirm) e.confirm = "Passwords don't match.";
  if (!consent) e.consent = "You need to accept the privacy policy to create an account.";
  return e;
}
