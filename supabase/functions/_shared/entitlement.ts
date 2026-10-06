// Single definition of who gets Zero+ and how much free Zero usage there is.
// The rule matches the original stripe-webhook: Zero+ while the Stripe
// subscription status is 'active' or 'trialing'; anything else (past_due,
// unpaid, canceled, incomplete, ...) means no Zero+.

export const ENTITLED_STATUSES = ["active", "trialing"] as const;

export function isEntitledStatus(status: string | null | undefined): boolean {
  return !!status && (ENTITLED_STATUSES as readonly string[]).includes(status);
}

// Keys inside profiles.settings that only the server may write.
// Mirrored by the protect_billing_settings trigger in the database.
export const PROTECTED_SETTINGS_KEYS = [
  "zeroPlus",
  "zeroPlusStatus",
  "stripeCustomerId",
  "stripeSubscriptionId",
] as const;

// Free tier: 10 Zero questions per calendar month (unchanged from before).
export const FREE_ZERO_LIMIT = 10;

/** Month bucket for the free allowance, in UK time: "YYYY-MM". */
export function monthKeyLondon(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  return `${y}-${m}`;
}
