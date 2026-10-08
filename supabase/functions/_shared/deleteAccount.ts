// Self service account deletion (ZC 113). Web standard APIs only, so this
// runs in Deno (Supabase) and in Node (vitest). Wiring: ../delete-account.
//
// The account deleted is ALWAYS the one the bearer token belongs to. The
// request body is never read for a user id; it only has to carry
// { "confirm": true } so a stray call can't delete anything.
//
// Order:
//   1. verify the session (Supabase Auth, server side)
//   2. if there is a live Zero+ subscription, cancel it in Stripe first, so
//      nobody is charged for an account that no longer exists. If that fails,
//      stop: nothing is deleted.
//   3. delete the Auth user. profiles, shifts, push_subscriptions,
//      subscriptions and zero_usage go with it (ON DELETE CASCADE).
//
// Logs carry the step and an error message only: never tokens, headers,
// emails or user ids.

import { json } from "./http.ts";
import type { AuthUser } from "./http.ts";

/** Stripe statuses where the subscription will never charge again. */
export const ENDED_STATUSES = ["canceled", "incomplete_expired", "none"] as const;

export type BillingRow = { status: string | null; stripe_subscription_id: string | null } | null;

export type DeleteAccountDeps = {
  getUser(authHeader: string | null): Promise<AuthUser | null>;
  getBilling(userId: string): Promise<BillingRow>;
  /** Cancel immediately. Resolves "canceled" or "already_gone". Undefined when Stripe isn't configured. */
  cancelSubscription?: (subscriptionId: string) => Promise<"canceled" | "already_gone">;
  deleteUser(userId: string): Promise<void>;
  log?: (...args: unknown[]) => void;
};

export const MESSAGES = {
  unauthenticated: "Your session has ended. Sign in again to delete your account.",
  confirm: "Confirm that you want to delete your account.",
  billing: "We couldn't cancel your Zero+ subscription, so your account hasn't been deleted. Try again in a few minutes.",
  failed: "We couldn't delete your account. Nothing has been removed. Please try again.",
} as const;

export function hasLiveSubscription(row: BillingRow): boolean {
  if (!row?.stripe_subscription_id) return false;
  return !(ENDED_STATUSES as readonly string[]).includes(row.status || "none");
}

async function confirmed(req: Request): Promise<boolean> {
  try {
    const body = await req.json();
    return !!body && typeof body === "object" && body.confirm === true;
  } catch {
    return false;
  }
}

export async function handleDeleteAccount(req: Request, deps: DeleteAccountDeps): Promise<Response> {
  const log = deps.log || console.error;
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // 1. Who is asking: from the verified token only.
  let user: AuthUser | null = null;
  try {
    user = await deps.getUser(req.headers.get("Authorization"));
  } catch (e) {
    log("delete-account auth check failed", (e as Error)?.message || "unknown");
  }
  if (!user?.id) return json({ error: "unauthenticated", message: MESSAGES.unauthenticated }, 401);

  if (!(await confirmed(req))) return json({ error: "not_confirmed", message: MESSAGES.confirm }, 400);

  // 2. Stop billing before anything is deleted.
  try {
    const billing = await deps.getBilling(user.id);
    if (hasLiveSubscription(billing)) {
      if (!deps.cancelSubscription) {
        log("delete-account live subscription but Stripe is not configured");
        return json({ error: "billing", message: MESSAGES.billing }, 503);
      }
      await deps.cancelSubscription(billing!.stripe_subscription_id!);
    }
  } catch (e) {
    log("delete-account billing step failed", (e as Error)?.message || "unknown");
    return json({ error: "billing", message: MESSAGES.billing }, 502);
  }

  // 3. Delete the Auth user; the database cascades the rest.
  try {
    await deps.deleteUser(user.id);
  } catch (e) {
    log("delete-account delete failed", (e as Error)?.message || "unknown");
    return json({ error: "server_error", message: MESSAGES.failed }, 500);
  }

  return json({ deleted: true });
}
