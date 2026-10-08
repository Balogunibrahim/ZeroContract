// Shift, payday and "you're owed" push reminders (audit blocker B1).
// Logic only: no Deno or network imports, so it's tested under vitest
// (tests/functions/reminders.test.js). Wiring: ../send-reminders/index.ts
//
// Only the scheduled job may run this. It must send the shared secret in the
// `x-cron-secret` header; anything else gets 401 before any database or push
// work happens. The response carries counts only: never user ids,
// subscription ids or internal error detail.
//
// Reminder behaviour is unchanged from the version that was deployed before
// this file existed (all times Europe/London; the job runs every 15 minutes):
//   08:30 to 09:30  "Payday tomorrow" for each shift whose payday is tomorrow
//   18:30 to 19:30  "Shift tomorrow" for each shift tomorrow
//   any run         "Shift starting soon" for a shift today starting in 45 to 75 min
//   08:30 to 09:30  "You're owed money", at most once every 7 days per user,
//                   for unpaid shifts whose payday has passed (users with a
//                   push subscription only)
// Each shift reminder is flagged as sent so it never repeats.

export const SECRET_HEADER = "x-cron-secret";
export const MIN_SECRET_LENGTH = 32;

export interface ReminderShift {
  id: string;
  user_id: string;
  start_time?: string | null;
}
export interface OverdueShift {
  user_id: string;
  hours: number | string | null;
  rate: number | string | null;
}

/** Database access the reminders need (service role in production). */
export interface ReminderStore {
  paydayShifts(paydayDate: string): Promise<ReminderShift[]>; // payday = date, payday reminder not sent
  dayBeforeShifts(shiftDate: string): Promise<ReminderShift[]>; // date = date, day before reminder not sent
  hourBeforeShifts(shiftDate: string): Promise<ReminderShift[]>; // date = date, hour before reminder not sent
  markSent(shiftId: string, flag: "payday_reminder_sent" | "day_before_reminder_sent" | "hour_before_reminder_sent"): Promise<void>;
  subscribedUserIds(): Promise<string[]>;
  overdueUnpaidShifts(today: string): Promise<OverdueShift[]>; // unpaid, date < today, payday set and < today
  lastOwedReminder(userId: string): Promise<string | null>;
  setLastOwedReminder(userId: string, date: string): Promise<void>;
}

/** Sends one notification to every push subscription the user has. */
export type SendToUser = (userId: string, title: string, body: string) => Promise<void>;

export interface ReminderDeps {
  secret: string | undefined;
  store: ReminderStore;
  sendToUser: SendToUser;
  now?: () => Date;
  /** Internal log (function logs). Never given user or subscription ids. */
  log?: (message: string) => void;
}

// ---- Auth ----------------------------------------------------------------

/** Compare without leaking where the strings differ through timing. */
export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

export type AuthResult = "ok" | "not_configured" | "unauthorised";

/** Is this request from the scheduled job? */
export function authorise(req: Request, secret: string | undefined): AuthResult {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return "not_configured";
  const given = req.headers.get(SECRET_HEADER);
  if (!given) return "unauthorised";
  return timingSafeEqual(given, secret) ? "ok" : "unauthorised";
}

// ---- Dates (Europe/London) -----------------------------------------------

export function londonDateStr(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function londonTimeStr(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}
function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return londonDateStr(new Date(Date.UTC(y, m - 1, d) + days * 86400000));
}
function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}
function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// ---- Reminders -------------------------------------------------------------

export interface ReminderCounts {
  sent: number;
  owedSent: number;
}

/** Run one pass of the reminders. Same behaviour as the previous deployed version. */
export async function runReminders(store: ReminderStore, sendToUser: SendToUser, now: Date): Promise<ReminderCounts> {
  const todayStr = londonDateStr(now);
  const tomorrowStr = addDays(todayStr, 1);
  const nowMin = toMinutes(londonTimeStr(now));
  const morning = nowMin >= 510 && nowMin <= 570; // 08:30 to 09:30
  const evening = nowMin >= 1110 && nowMin <= 1170; // 18:30 to 19:30
  let sent = 0;

  if (morning) {
    for (const s of await store.paydayShifts(tomorrowStr)) {
      await sendToUser(s.user_id, "Payday tomorrow", "Your pay is due tomorrow.");
      await store.markSent(s.id, "payday_reminder_sent");
      sent++;
    }
  }

  if (evening) {
    for (const s of await store.dayBeforeShifts(tomorrowStr)) {
      await sendToUser(s.user_id, "Shift tomorrow", `You have a shift starting at ${s.start_time?.slice(0, 5)}.`);
      await store.markSent(s.id, "day_before_reminder_sent");
      sent++;
    }
  }

  for (const s of await store.hourBeforeShifts(todayStr)) {
    if (!s.start_time) continue;
    const diff = toMinutes(s.start_time.slice(0, 5)) - nowMin;
    if (diff >= 45 && diff <= 75) {
      await sendToUser(s.user_id, "Shift starting soon", `Your shift starts at ${s.start_time.slice(0, 5)}.`);
      await store.markSent(s.id, "hour_before_reminder_sent");
      sent++;
    }
  }

  let owedSent = 0;
  if (morning) {
    const subscribed = new Set(await store.subscribedUserIds());
    if (subscribed.size > 0) {
      const owedByUser = new Map<string, { total: number; count: number }>();
      for (const s of await store.overdueUnpaidShifts(todayStr)) {
        if (!subscribed.has(s.user_id)) continue;
        const cur = owedByUser.get(s.user_id) ?? { total: 0, count: 0 };
        cur.total += (Number(s.hours) || 0) * (Number(s.rate) || 0);
        cur.count += 1;
        owedByUser.set(s.user_id, cur);
      }
      for (const [userId, { total, count }] of owedByUser) {
        if (total < 1) continue;
        const last = await store.lastOwedReminder(userId);
        if (last && daysBetween(last, todayStr) < 7) continue;
        await sendToUser(
          userId,
          "You're owed money",
          `£${total.toFixed(2)} across ${count} shift${count > 1 ? "s" : ""} is past its payday but not marked paid. Chase it up, then tick it off.`,
        );
        await store.setLastOwedReminder(userId, todayStr);
        owedSent++;
        sent++;
      }
    }
  }

  return { sent, owedSent };
}

// ---- HTTP ------------------------------------------------------------------

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/**
 * The request handler. Rejects anything that isn't the scheduled job before
 * touching the store or push. Responses: 200 { ok, sent, owedSent },
 * 401 { ok: false, error: "unauthorised" }, 405, 500 { ok: false, error }.
 */
export async function handleSendReminders(req: Request, deps: ReminderDeps): Promise<Response> {
  const log = deps.log ?? (() => {});
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const auth = authorise(req, deps.secret);
  if (auth === "not_configured") {
    log("send-reminders: REMINDERS_CRON_SECRET is missing or too short; refusing to run");
    return json({ ok: false, error: "not_configured" }, 500);
  }
  if (auth !== "ok") {
    log("send-reminders: rejected a request without a valid secret");
    return json({ ok: false, error: "unauthorised" }, 401);
  }

  try {
    const { sent, owedSent } = await runReminders(deps.store, deps.sendToUser, (deps.now ?? (() => new Date()))());
    log(`send-reminders: done, sent ${sent} (owed ${owedSent})`);
    return json({ ok: true, sent, owedSent });
  } catch (e) {
    // No database, push or user detail in the response.
    log(`send-reminders: failed (${e instanceof Error ? e.name : "error"})`);
    return json({ ok: false, error: "reminders_failed" }, 500);
  }
}

/**
 * Push delivery for one user, given the user's subscriptions. Expired ones
 * (404 or 410 from the push service) are removed. Errors are swallowed per
 * subscription so one bad endpoint can't stop the run; counts are logged,
 * ids are not.
 */
export async function deliverToSubscriptions(
  subs: { id: string; subscription: unknown }[],
  payload: string,
  push: (subscription: unknown, payload: string) => Promise<unknown>,
  removeSubscription: (id: string) => Promise<void>,
  log: (message: string) => void = () => {},
): Promise<{ delivered: number; failed: number; removed: number }> {
  let delivered = 0, failed = 0, removed = 0;
  for (const sub of subs) {
    try {
      await push(sub.subscription, payload);
      delivered++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      failed++;
      if (status === 404 || status === 410) {
        await removeSubscription(sub.id);
        removed++;
      } else {
        log(`send-reminders: push failed with status ${status ?? "unknown"}`);
      }
    }
  }
  return { delivered, failed, removed };
}
