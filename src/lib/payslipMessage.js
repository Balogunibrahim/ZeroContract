// A neutral message the user can send to payroll after a payslip check
// (ZC 082). It states what was recorded and what the payslip shows, and asks
// a question. It never accuses anyone or assumes who is right.
import { formatAmount, formatHours } from "./format";

/** @returns {string|null} null when there's nothing to ask about. */
export function payrollMessage({ check, periodLabel, name = "" }) {
  const g = check?.checks?.gross;
  if (!g || check.result === "matched" || check.result === "unverifiable" || g.payslip === null) return null;
  const h = check.checks.hours;
  const shifts = check.recorded.shiftCount;
  const recordedHours = formatHours(check.recorded.hours);
  const lines = [
    "Hi,",
    "",
    `I've been checking my payslip for ${periodLabel}. I have ${shifts} shift${shifts === 1 ? "" : "s"} recorded, ${recordedHours} in total, which I make ${formatAmount(g.recorded)} gross. The payslip shows ${formatAmount(g.payslip)}${h.payslip !== null ? ` for ${formatHours(h.payslip)}` : ""}.`,
    "",
    g.diff > 0
      ? `That's ${formatAmount(g.diff)} more than I expected. Could you let me know what the extra is for, so I can keep my records right?`
      : g.status === "match"
        ? "The pay matches, but the hours are different from my records. Could you let me know which hours were paid?"
        : `That's ${formatAmount(Math.abs(g.diff))} less than I expected. Could you take a look and let me know if I've missed something?`,
    "",
    `Thanks${name ? `,\n${name}` : ""}`,
  ];
  return lines.join("\n");
}
