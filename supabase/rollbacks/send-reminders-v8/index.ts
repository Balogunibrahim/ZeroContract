// ROLLBACK ONLY. The send-reminders source that was live (version 8) before
// audit blocker B1 was fixed, copied from the deployed function on
// 8 October 2026 so it can be restored if the new version misbehaves.
// It accepts calls from anyone and returns user and subscription ids in its
// log: do not deploy it except to roll back. See docs/release/reminders-rollout.md.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "jsr:@supabase/supabase-js@2";

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;

webpush.setVapidDetails(
  "mailto:balooopy30@gmail.com",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

function londonDateStr(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function londonTimeStr(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d) + days * 86400000);
  return londonDateStr(shifted);
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round(
    (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000
  );
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

async function sendToUser(userId: string, title: string, body: string, log: string[]) {
  const { data: subs, error: fetchError } = await supabase
    .from("push_subscriptions")
    .select("*")
    .eq("user_id", userId);

  if (fetchError) {
    log.push(`fetch subscriptions error: ${fetchError.message}`);
    return;
  }
  if (!subs || subs.length === 0) {
    log.push(`no subscriptions found for user ${userId}`);
    return;
  }

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        sub.subscription,
        JSON.stringify({ title, body, url: "/" })
      );
      log.push(`sent ok to subscription ${sub.id}`);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string; body?: string };
      log.push(
        `send failed for subscription ${sub.id}: status=${e.statusCode} message=${e.message} body=${e.body}`
      );
      if (e.statusCode === 404 || e.statusCode === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        log.push(`deleted expired subscription ${sub.id}`);
      }
    }
  }
}

Deno.serve(async () => {
  const log: string[] = [];
  const now = new Date();
  const todayStr = londonDateStr(now);
  const tomorrowStr = addDays(todayStr, 1);
  const nowMin = toMinutes(londonTimeStr(now));

  let sentCount = 0;

  if (nowMin >= 510 && nowMin <= 570) {
    const { data: paydayShifts } = await supabase
      .from("shifts")
      .select("id, user_id")
      .eq("payday", tomorrowStr)
      .or("payday_reminder_sent.is.null,payday_reminder_sent.eq.false");
    for (const s of paydayShifts ?? []) {
      await sendToUser(s.user_id, "Payday tomorrow", "Your pay is due tomorrow.", log);
      await supabase.from("shifts").update({ payday_reminder_sent: true }).eq("id", s.id);
      sentCount++;
    }
  }

  if (nowMin >= 1110 && nowMin <= 1170) {
    const { data: tomorrowShifts } = await supabase
      .from("shifts")
      .select("id, user_id, start_time")
      .eq("date", tomorrowStr)
      .or("day_before_reminder_sent.is.null,day_before_reminder_sent.eq.false");
    for (const s of tomorrowShifts ?? []) {
      await sendToUser(
        s.user_id,
        "Shift tomorrow",
        `You have a shift starting at ${s.start_time?.slice(0, 5)}.`,
        log
      );
      await supabase.from("shifts").update({ day_before_reminder_sent: true }).eq("id", s.id);
      sentCount++;
    }
  }

  const { data: todayShifts } = await supabase
    .from("shifts")
    .select("id, user_id, start_time")
    .eq("date", todayStr)
    .or("hour_before_reminder_sent.is.null,hour_before_reminder_sent.eq.false");
  for (const s of todayShifts ?? []) {
    const startMin = toMinutes(s.start_time.slice(0, 5));
    const diff = startMin - nowMin;
    if (diff >= 45 && diff <= 75) {
      await sendToUser(
        s.user_id,
        "Shift starting soon",
        `Your shift starts at ${s.start_time.slice(0, 5)}.`,
        log
      );
      await supabase.from("shifts").update({ hour_before_reminder_sent: true }).eq("id", s.id);
      sentCount++;
    }
  }

  // Weekly "you're owed money" reminder ----------------------------------
  // Overdue = unpaid shift whose payday has already passed. Runs in the same
  // morning window as the payday reminder (08:30–09:30 London) and is capped
  // to once every 7 days per user via profiles.owed_reminder_sent_on.
  let owedSent = 0;
  if (nowMin >= 510 && nowMin <= 570) {
    const { data: subRows } = await supabase
      .from("push_subscriptions")
      .select("user_id");
    const subUsers = new Set((subRows ?? []).map((r) => r.user_id));

    if (subUsers.size > 0) {
      const { data: overdue } = await supabase
        .from("shifts")
        .select("user_id, hours, rate")
        .eq("paid", false)
        .lt("date", todayStr)
        .not("payday", "is", null)
        .lt("payday", todayStr);

      const owedByUser = new Map<string, { total: number; count: number }>();
      for (const s of overdue ?? []) {
        if (!subUsers.has(s.user_id)) continue;
        const cur = owedByUser.get(s.user_id) ?? { total: 0, count: 0 };
        cur.total += (Number(s.hours) || 0) * (Number(s.rate) || 0);
        cur.count += 1;
        owedByUser.set(s.user_id, cur);
      }

      for (const [userId, { total, count }] of owedByUser) {
        if (total < 1) continue;

        const { data: prof } = await supabase
          .from("profiles")
          .select("owed_reminder_sent_on")
          .eq("id", userId)
          .single();
        const last = prof?.owed_reminder_sent_on as string | null;
        if (last && daysBetween(last, todayStr) < 7) continue;

        const amount = "£" + total.toFixed(2);
        await sendToUser(
          userId,
          "You're owed money",
          `${amount} across ${count} shift${count > 1 ? "s" : ""} is past its payday but not marked paid. Chase it up, then tick it off.`,
          log
        );
        await supabase
          .from("profiles")
          .update({ owed_reminder_sent_on: todayStr })
          .eq("id", userId);
        owedSent++;
        sentCount++;
      }
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      sent: sentCount,
      owedSent,
      today: todayStr,
      tomorrow: tomorrowStr,
      nowMin,
      log,
    }),
    { headers: { "Content-Type": "application/json" } }
  );
});
