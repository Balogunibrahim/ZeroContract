// ============================================================
//  Zero Contract — notification nudges
//  Turns the numbers the app already knows into a short list of
//  timely, useful prompts ("you're owed £X", "payday in 2 days",
//  "this shift's travel eats a third of your pay").
//
//  Pure + side-effect free: give it the enriched shifts plus a few
//  already-computed totals and it returns an array of nudge objects.
//  Each nudge:
//    { id, tone, emoji, title, body, tab }
//  tone: "danger" | "gold" | "green" | "neutral"  (drives the colour)
//  tab:  which tab the bell should open when the nudge is tapped
// ============================================================

import { daysUntil, formatMoney } from "../theme";

function moneyOwed(shifts, today) {
  const unpaidPast = shifts.filter((s) => !s.paid && s.date < today);
  const total = unpaidPast.reduce((sum, s) => sum + (s.earnings || 0), 0);
  const overdue = unpaidPast.filter((s) => s.payday && s.payday < today);
  return { unpaidPast, total, overdue };
}

// Real take-home rate for a single shift, after its travel cost.
function realRate(shift) {
  if (!shift.hours || shift.hours <= 0) return null;
  return (shift.earnings - (shift.travelCost || 0)) / shift.hours;
}

/**
 * Build the notification list.
 * @param {Array} shifts   enriched shifts (with .earnings)
 * @param {Object} ctx     { today, nextPayday, nextShift }
 * @returns {Array} nudges, most urgent first
 */
export function buildNudges(shifts, ctx = {}) {
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const nextPayday = ctx.nextPayday || null;
  const nextShift = ctx.nextShift || null;
  const nudges = [];

  // 1. Money you're owed --------------------------------------------------
  const { total, overdue, unpaidPast } = moneyOwed(shifts, today);
  if (total > 0) {
    if (overdue.length > 0) {
      nudges.push({
        id: "owed-overdue",
        tone: "danger",
        emoji: "⏰",
        title: `${formatMoney(total)} owed — some overdue`,
        body:
          `${overdue.length} shift${overdue.length > 1 ? "s have" : " has"} passed ` +
          `their payday but ${overdue.length > 1 ? "aren't" : "isn't"} marked paid. ` +
          `Chase it up, then tick it off.`,
        tab: "money",
      });
    } else {
      nudges.push({
        id: "owed",
        tone: "gold",
        emoji: "💷",
        title: `You're owed ${formatMoney(total)}`,
        body: `${unpaidPast.length} worked shift${unpaidPast.length > 1 ? "s" : ""} not marked paid yet. Tick them off when the money lands.`,
        tab: "money",
      });
    }
  }

  // 2. Payday coming up ---------------------------------------------------
  const pdDays = daysUntil(nextPayday);
  if (pdDays != null && pdDays >= 0 && pdDays <= 3) {
    const when = pdDays === 0 ? "today" : pdDays === 1 ? "tomorrow" : `in ${pdDays} days`;
    nudges.push({
      id: `payday-${nextPayday}`,
      tone: "gold",
      emoji: "📅",
      title: `Payday ${when}`,
      body:
        total > 0
          ? `${formatMoney(total)} is due to land. Check it arrives in full.`
          : `Your next payday is coming up.`,
      tab: "money",
    });
  }

  // 3. Next shift is today / tomorrow ------------------------------------
  if (nextShift) {
    const nsDays = daysUntil(nextShift.date);
    if (nsDays != null && nsDays >= 0 && nsDays <= 1) {
      const when = nsDays === 0 ? "today" : "tomorrow";
      const time = nextShift.start && nextShift.end ? `${nextShift.start}–${nextShift.end}` : "";
      nudges.push({
        id: `shift-${nextShift.id || nextShift.date}`,
        tone: "green",
        emoji: "🗓️",
        title: `Shift ${when}${time ? ` · ${time}` : ""}`,
        body:
          `${nextShift.hours ? nextShift.hours.toFixed(1) + "h" : ""}` +
          `${nextShift.employer ? " at " + nextShift.employer : ""}` +
          `${nextShift.earnings ? " · " + formatMoney(nextShift.earnings) : ""}`.trim() ||
          "You've got a shift coming up.",
        tab: "planner",
      });
    }
  }

  // 4. Travel is eating an upcoming shift's pay --------------------------
  const upcomingWithTravel = shifts
    .filter((s) => s.date >= today && (s.travelCost || 0) > 0 && s.earnings > 0)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const s of upcomingWithTravel) {
    const share = (s.travelCost || 0) / s.earnings;
    if (share >= 0.2) {
      const rr = realRate(s);
      nudges.push({
        id: `travel-${s.id || s.date}`,
        tone: "danger",
        emoji: "🚌",
        title: `Travel eats ${Math.round(share * 100)}% of a shift's pay`,
        body:
          `Your ${s.employer ? s.employer + " " : ""}shift costs ${formatMoney(s.travelCost)} to get to` +
          `${rr != null ? ` — a real rate of ${formatMoney(rr)}/h` : ""}. Worth a look.`,
        tab: "travel",
      });
      break; // one travel warning is enough
    }
  }

  return nudges;
}
