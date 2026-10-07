// Zero actions (ZC 092): turn an answer into a next step in the app.
// Actions are chosen here, on the device, from the question and the typed
// context (lib/zeroContext.js). The AI never decides where the app goes,
// and an action only appears when there's something to act on.

export const ACTIONS = {
  review_unpaid: { label: "Review unpaid shifts" },
  check_payslip: { label: "Check a payslip" },
  view_next_shift: { label: "View next shift" },
  calculate_take_home: { label: "See my take home" },
  explain_tax: { label: "Explain my tax" },
  draft_payroll_message: { label: "Draft a payroll message" },
};

/**
 * Where each action goes. App.jsx turns this into navigation.
 *   screen: the tab to open; focus: what to show there.
 */
export const DESTINATIONS = {
  review_unpaid: { screen: "work", focus: { filter: "unpaid" } },
  check_payslip: { screen: "money", focus: { openPayslip: true } },
  view_next_shift: { screen: "work", focus: { shiftDetails: "next" } },
  calculate_take_home: { screen: "money", focus: { section: "breakdown" } },
  explain_tax: { screen: "money", focus: { section: "takehome", showMaths: true } },
  draft_payroll_message: { screen: "zero", focus: { ask: "Draft a short, polite message to payroll about my unpaid shifts." } },
};

const RULES = [
  { key: "review_unpaid", words: ["owed", "unpaid", "not paid", "outstanding", "chase", "missing pay"] },
  { key: "draft_payroll_message", words: ["message", "email", "draft", "write to", "payroll", "chase", "contact"] },
  { key: "check_payslip", words: ["payslip", "pay slip", "wage slip", "underpaid", "paid right", "short paid", "difference"] },
  { key: "view_next_shift", words: ["next shift", "my shift", "working next", "when do i work", "tomorrow", "rota"] },
  { key: "calculate_take_home", words: ["take home", "after tax", "keep", "net", "lower this month", "how much will i"] },
  { key: "explain_tax", words: ["tax", "national insurance", " ni ", "tax code", "deduction", "set aside"] },
];

/** Is the action useful given what the user has? */
function available(key, ctx) {
  const unpaid = ctx?.unpaidMoney?.shifts > 0;
  const issue = (ctx?.payslipIssues || []).length > 0;
  switch (key) {
    case "review_unpaid": return unpaid;
    case "draft_payroll_message": return unpaid || issue;
    case "view_next_shift": return (ctx?.upcomingShifts || []).length > 0;
    case "explain_tax": return !!ctx?.earningsSummary?.taxYear;
    default: return true;
  }
}

/**
 * Up to two actions for a question, most relevant first.
 * @param {string} question
 * @param {object} ctx  ZeroContext
 * @returns {string[]} action keys
 */
export function suggestActions(question, ctx, max = 2) {
  const q = ` ${String(question || "").toLowerCase()} `;
  const out = [];
  for (const r of RULES) {
    if (out.length >= max) break;
    // Don't offer to draft a message in reply to a request for one.
    if (r.key === "draft_payroll_message" && /\bdraft\b/.test(q)) continue;
    if (r.words.some((w) => q.includes(w)) && available(r.key, ctx) && !out.includes(r.key)) out.push(r.key);
  }
  // A payslip that didn't match is worth surfacing when talking about pay.
  if (out.length < max && (ctx?.payslipIssues || []).length && /pay|owed|money|wage/.test(q) && !out.includes("check_payslip")) out.push("check_payslip");
  return out;
}
