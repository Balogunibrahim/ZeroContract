// Auth calls for the app. Same Supabase project, rules and user metadata as
// the web app: sign up sends the shared signupMetadata (first name, tax
// region, privacy consent and policy version, which the D6 database check
// requires). The only differences are native: email links come back to the
// app (decision D3), and the PKCE flow is used.
import type { AuthError, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { signInWithEmail, signupMetadata } from "@/shared";
import { callbackUrl } from "./links";

export type TaxRegion = "rest_of_uk" | "scotland" | "skip";
export type SignupDetails = { firstName: string; taxRegion: TaxRegion };

type Result<T = null> = { data: T; error: AuthError | Error | null };

const norm = (email: string) => email.trim();

export async function signIn(supabase: SupabaseClient, email: string, password: string): Promise<Result<Session | null>> {
  const { data, error } = await signInWithEmail(supabase, norm(email), password);
  return { data: data?.session ?? null, error };
}

/** Creates the account. `needsConfirmation` is true when Supabase waits for the email link. */
export async function signUp(
  supabase: SupabaseClient,
  email: string,
  password: string,
  details: SignupDetails,
): Promise<Result<{ user: User | null; needsConfirmation: boolean }>> {
  const { data, error } = await supabase.auth.signUp({
    email: norm(email),
    password,
    options: { data: signupMetadata(details), emailRedirectTo: callbackUrl("signup") },
  });
  return { data: { user: data?.user ?? null, needsConfirmation: !data?.session }, error };
}

/** Sends the confirmation email again (Supabase rate limits this and answers the same for any address). */
export async function resendConfirmation(supabase: SupabaseClient, email: string): Promise<Result> {
  const { error } = await supabase.auth.resend({ type: "signup", email: norm(email), options: { emailRedirectTo: callbackUrl("signup") } });
  return { data: null, error };
}

export async function sendPasswordReset(supabase: SupabaseClient, email: string): Promise<Result> {
  const { error } = await supabase.auth.resetPasswordForEmail(norm(email), { redirectTo: callbackUrl("recovery") });
  return { data: null, error };
}

/** Turns the one time code from an email link into a session on this device. */
export async function exchangeCode(supabase: SupabaseClient, code: string): Promise<Result<Session | null>> {
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  return { data: data?.session ?? null, error };
}

export async function updatePassword(supabase: SupabaseClient, password: string): Promise<Result> {
  const { error } = await supabase.auth.updateUser({ password });
  return { data: null, error };
}

/**
 * Signs out of this device only, like the web app's signOutThisDevice. The
 * web version also clears its offline shift queue; the app has none yet
 * (Phase 6). The local session is always removed, even when offline.
 */
export async function signOutThisDevice(supabase: SupabaseClient): Promise<Result> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return { data: null, error: error ?? null };
}
