// send-reminders: push reminders for shifts, paydays and money still owed.
// Run every 15 minutes by the cron job "send-shift-reminders" (pg_cron +
// pg_net). Deployed with verify_jwt = FALSE because the caller is the
// database, not a user; instead every request must carry the shared secret
// in the `x-cron-secret` header, checked before any work is done.
// Logic and tests: ../_shared/reminders.ts, tests/functions/reminders.test.js
// Rollout steps (secret, cron header): docs/release/reminders-rollout.md
//
// Required secrets: REMINDERS_CRON_SECRET (at least 32 characters),
//                   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
// Injected:         SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import webpush from "npm:web-push@3.6.7";
import { admin } from "../_shared/supabase.ts";
import { deliverToSubscriptions, handleSendReminders, type ReminderStore } from "../_shared/reminders.ts";

const log = (message: string) => console.log(message);

webpush.setVapidDetails("mailto:balooopy30@gmail.com", Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

// Query failures behave as before: that step finds nothing this run and the
// next run (15 minutes later) tries again. Only a generic note is logged.
const rows = async <T>(label: string, query: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> => {
  const { data, error } = await query;
  if (error) log(`send-reminders: ${label} query failed`);
  return data ?? [];
};

const store: ReminderStore = {
  paydayShifts: (date) =>
    rows("payday", admin.from("shifts").select("id, user_id").eq("payday", date).or("payday_reminder_sent.is.null,payday_reminder_sent.eq.false")),
  dayBeforeShifts: (date) =>
    rows("day before", admin.from("shifts").select("id, user_id, start_time").eq("date", date).or("day_before_reminder_sent.is.null,day_before_reminder_sent.eq.false")),
  hourBeforeShifts: (date) =>
    rows("hour before", admin.from("shifts").select("id, user_id, start_time").eq("date", date).or("hour_before_reminder_sent.is.null,hour_before_reminder_sent.eq.false")),
  async markSent(id, flag) {
    await admin.from("shifts").update({ [flag]: true }).eq("id", id);
  },
  async subscribedUserIds() {
    return (await rows<{ user_id: string }>("subscriptions", admin.from("push_subscriptions").select("user_id"))).map((r) => r.user_id);
  },
  overdueUnpaidShifts: (today) =>
    rows("overdue", admin.from("shifts").select("user_id, hours, rate").eq("paid", false).lt("date", today).not("payday", "is", null).lt("payday", today)),
  async lastOwedReminder(userId) {
    const { data } = await admin.from("profiles").select("owed_reminder_sent_on").eq("id", userId).single();
    return (data?.owed_reminder_sent_on as string | null) ?? null;
  },
  async setLastOwedReminder(userId, date) {
    await admin.from("profiles").update({ owed_reminder_sent_on: date }).eq("id", userId);
  },
};

async function sendToUser(userId: string, title: string, body: string) {
  const { data: subs, error } = await admin.from("push_subscriptions").select("id, subscription").eq("user_id", userId);
  if (error) {
    log("send-reminders: could not read push subscriptions");
    return;
  }
  if (!subs?.length) return;
  await deliverToSubscriptions(
    subs,
    JSON.stringify({ title, body, url: "/" }),
    (subscription, payload) => webpush.sendNotification(subscription as webpush.PushSubscription, payload),
    async (id) => { await admin.from("push_subscriptions").delete().eq("id", id); },
    log,
  );
}

Deno.serve((req) => handleSendReminders(req, { secret: Deno.env.get("REMINDERS_CRON_SECRET"), store, sendToUser, log }));
