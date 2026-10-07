// Zero's offline answers (ZC 090): used when the AI can't be reached. Same
// rules as the AI: short, figures only from the user's data, estimates
// labelled, neutral wording. Most specific questions are matched first, so
// "What money am I still owed?" is about unpaid shifts, not tax.
import { employerRates } from "./finance/shifts";
import { totalsFor } from "./finance/work";
import { daysBetween } from "./finance/dates";
import { formatAmount, formatHours, formatShortDate } from "./format";

export const ZERO_STARTERS = [
  "How much will I take home?",
  "What money am I still owed?",
  "Check my next shift",
  "Explain my payslip",
  "Why is my take home lower this month?",
];

const yearLabel = (t) => (t?.taxYear ? `${t.taxYear.key.replace("-", "/")} tax year` : "current tax year");

/**
 * @param {string} q
 * @param {object} ctx { shifts (enriched), taxEstimate, totalEarned, totalUnpaid, nextPayday, today }
 * @returns {{ text: string, bars?: Array, caption?: string }}
 */
export function localAnswer(q, ctx) {
  const s = String(q || "").toLowerCase();
  const { shifts = [], taxEstimate, totalEarned = 0, totalUnpaid = 0, nextPayday, today } = ctx;
  const has = (...w) => w.some((x) => s.includes(x));

  if (has("draft", "message to payroll", "write to")) {
    const unpaid = shifts.filter((x) => x.date < today && !x.paid);
    if (!unpaid.length) return { text: "Every completed shift is marked as paid, so there's nothing to ask payroll about." };
    const list = unpaid.slice(0, 5).map((x) => `${formatShortDate(x.date)}${x.employer ? ` (${x.employer})` : ""}: ${formatHours(x.hours)}, ${formatAmount(x.earnings)}`).join("\n");
    return { text: `Here's a draft you can copy:\n\nHi,\n\nI have ${unpaid.length} shift${unpaid.length === 1 ? "" : "s"} recorded that I haven't seen on a payslip yet, ${formatAmount(totalUnpaid)} in total:\n${list}\n\nCould you let me know when these will be paid? Thanks` };
  }
  if (has("owed", "unpaid", "not paid", "outstanding", "still owe")) {
    const unpaid = shifts.filter((x) => x.date < today && !x.paid);
    return {
      text: unpaid.length
        ? `You have ${formatAmount(totalUnpaid)} from ${unpaid.length} completed shift${unpaid.length === 1 ? "" : "s"} still marked unpaid.`
        : "Every completed shift is marked as paid.",
    };
  }
  if (has("payslip")) {
    return { text: "Open Money, then Check a payslip. Upload the PDF or type the figures, and I'll compare them with the shifts you recorded for that pay period." };
  }
  if (has("next shift", "my shift", "when do i work", "working next")) {
    const next = shifts.filter((x) => x.date >= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start || "") < (b.start || "") ? -1 : 1))[0];
    if (!next) return { text: "You have no shifts planned. Add your next shift to see it here." };
    return { text: `Your next shift is ${formatShortDate(next.date)}${next.start && next.end ? `, ${next.start}–${next.end}` : ""}${next.employer ? ` at ${next.employer}` : ""}, worth ${formatAmount(next.earnings)} before tax (${formatHours(next.hours)}).` };
  }
  if (has("payday", "get paid", "next pay", "when am i paid")) {
    if (!nextPayday) return { text: "No payday is set on your shifts yet. Add one when you add or edit a shift." };
    const days = Math.max(0, daysBetween(today, nextPayday));
    return { text: `Your next payday is ${formatShortDate(nextPayday)}${days === 0 ? ", today" : `, in ${days} day${days === 1 ? "" : "s"}`}.` };
  }
  if (has("best", "which job", "highest", "pays the most", "real rate", "worth")) {
    const list = employerRates(shifts).filter((x) => x.realRate > 0);
    if (!list.length) return { text: "Add a few shifts with an employer and rate first, and I'll rank them by what they really pay." };
    const max = list[0].realRate;
    return {
      text: `${list[0].name} pays you best: ${formatAmount(list[0].realRate)} an hour once travel is taken off.`,
      bars: list.slice(0, 4).map((x) => ({ label: x.name, value: x.realRate, max, display: formatAmount(x.realRate) })),
      caption: "Real rate per hour, after travel",
    };
  }
  if (has("take home", "after tax", "keep", "net", "lower")) {
    if (!taxEstimate) return { text: "Set your tax region in Profile first, then I can estimate your take home." };
    return { text: `For the ${yearLabel(taxEstimate)}, on ${formatAmount(taxEstimate.grossEarnings)} of shifts, your estimated take home is about ${formatAmount(taxEstimate.estimatedTakeHome)}. Money shows the estimate for any week or month.` };
  }
  if (has("set aside", "tax", " ni", "national insurance")) {
    if (!taxEstimate) return { text: "Set your tax region in Profile and I'll estimate what to set aside." };
    return { text: `For the ${yearLabel(taxEstimate)}, set aside about ${formatAmount(taxEstimate.totalDeductions)} for tax and National Insurance on ${formatAmount(taxEstimate.grossEarnings)} of shifts. This is an estimate.` };
  }
  if (has("hours", "worked")) {
    const past = shifts.filter((x) => x.date < today);
    return { text: `You've worked ${formatHours(totalsFor(past).hours)} across ${past.length} shift${past.length === 1 ? "" : "s"}.` };
  }
  if (has("earn", "made", "income", "total")) {
    return { text: `You've earned ${formatAmount(totalEarned)} so far before tax${totalUnpaid > 0 ? `, with ${formatAmount(totalUnpaid)} still marked unpaid` : ""}.` };
  }
  return { text: "I'm offline right now. I can still answer about take home, money still owed, your next shift, payday, hours and your best paying job." };
}
