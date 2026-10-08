// What the Zero landing screen shows before a conversation starts (ZC 170).
// Everything comes from the existing finance engine: the tax year estimate
// (lib/finance/tax.js), the period share used by Money
// (lib/finance/breakdown.js periodTaxShare), unpaid and upcoming shifts.
// No new money rules, and nothing is shown that the data doesn't support.

import { periodTaxShare } from "./finance/breakdown";
import { taxYearGross } from "./finance/tax";
import { monthRange } from "./finance/money";
import { unpaidSummary } from "./finance/home";
import { formatAmount } from "./format";

const round2 = (n) => Math.round(n * 100) / 100;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const ONBOARDING_TEXT = "Add a few shifts and I'll start building your money picture.";

/** The four quick actions. `question` is asked through the normal Zero flow. */
export const QUICK_ACTIONS = [
  { id: "take-home", label: "Take home", question: "How much will I take home?" },
  { id: "tax", label: "Tax", question: "What tax am I paying?" },
  { id: "payslip", label: "Payslip", question: "Explain my payslip" },
  { id: "owed", label: "Money owed", question: "What money am I still owed?" },
];

export const POPULAR_QUESTIONS = [
  { id: "take-home", question: "How much will I take home?" },
  { id: "owed", question: "What money am I still owed?" },
  { id: "lower", question: "Why is my take home lower this month?" },
  { id: "payslip", question: "Explain my payslip" },
  { id: "tax", question: "What tax am I paying?" },
];

/**
 * The snapshot card.
 * @returns {{ kind: "take_home", amount, yearLabel, month } |
 *           { kind: "gross", amount, yearLabel, needsTaxRegion } |
 *           { kind: "empty" }}
 *   month: this calendar month's share of the estimate, or null when nothing was
 *   earned this month or the month is the whole tax year so far.
 */
export function zeroSnapshot({ shifts = [], taxEstimate, profile, today }) {
  if (!shifts.length) return { kind: "empty" };
  const yearGross = taxYearGross(shifts, today);
  const yearLabel = taxEstimate?.taxYear ? `${taxEstimate.taxYear.key.replace("-", "/")} tax year` : "This tax year";
  // No tax estimate (tax region not set), or nothing earned yet this tax year: gross only.
  if (!taxEstimate || yearGross <= 0) return { kind: "gross", amount: yearGross, yearLabel, needsTaxRegion: !taxEstimate };
  const { start, end } = monthRange(today);
  const monthShifts = shifts.filter((s) => s.date >= start && s.date <= end);
  const share = monthShifts.length ? periodTaxShare({ allShifts: shifts, selected: monthShifts, profile }) : null;
  return {
    kind: "take_home",
    amount: round2(taxEstimate.estimatedTakeHome),
    gross: round2(taxEstimate.grossEarnings),
    yearLabel,
    // Shown only when it adds something: some take home this month, and not
    // simply the whole tax year's figure again.
    month: share && share.takeHome > 0 && round2(share.takeHome) !== round2(taxEstimate.estimatedTakeHome) ? round2(share.takeHome) : null,
  };
}

/**
 * One insight from the user's own records, or null with too little data.
 * Priority: money still owed → what the next shifts are worth → how much of
 * each £1 is kept this tax year.
 */
export function zeroInsight({ shifts = [], taxEstimate, today }) {
  const unpaid = unpaidSummary(shifts, today);
  if (unpaid.count > 0 && unpaid.amount > 0) {
    return { id: "owed", icon: "owed", text: `You're still waiting for ${formatAmount(unpaid.amount)} across ${plural(unpaid.count, "shift")}.`, question: "What money am I still owed?" };
  }
  const upcoming = shifts.filter((s) => s.date >= today).slice(0, 3);
  if (upcoming.length) {
    const total = round2(upcoming.reduce((n, s) => n + (s.earnings || 0), 0));
    const lead = upcoming.length === 1 ? "Your next shift is" : `Your next ${upcoming.length} shifts are`;
    return { id: "upcoming", icon: "upcoming", text: `${lead} worth about ${formatAmount(total)} before tax.`, question: "How much will I take home?" };
  }
  if (taxEstimate && taxEstimate.grossEarnings > 0) {
    const pence = Math.round((taxEstimate.estimatedTakeHome / taxEstimate.grossEarnings) * 100);
    return { id: "keep", icon: "keep", text: `You keep about ${pence}p of every £1 you've earned this tax year, after estimated tax and NI.`, question: "What tax am I paying?" };
  }
  return null;
}
