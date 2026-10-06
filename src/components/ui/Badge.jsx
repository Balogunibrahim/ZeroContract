import { Check, Clock, AlertTriangle, CircleDashed, CalendarClock, HelpCircle, Equal, Sparkles } from "lucide-react";
import { cx } from "./cx";

/**
 * Small label. tone: "neutral" | "accent" | "info" | "success" | "danger" |
 * "warning" | "gold" | "outline"
 */
export function Badge({ tone = "neutral", icon = null, className, children, ...rest }) {
  return (
    <span className={cx("zc-badge", `zc-badge--${tone}`, className)} {...rest}>
      {icon}
      {children}
    </span>
  );
}

// Every status has an icon AND words, so it never relies on colour alone.
const STATUS = {
  upcoming: { tone: "info", Icon: CalendarClock, text: "Upcoming" },
  today: { tone: "accent", Icon: Clock, text: "Today" },
  completed: { tone: "neutral", Icon: Check, text: "Completed" },
  paid: { tone: "success", Icon: Check, text: "Paid" },
  unpaid: { tone: "warning", Icon: Clock, text: "Unpaid" },
  due: { tone: "warning", Icon: CalendarClock, text: "Due today" },
  overdue: { tone: "danger", Icon: AlertTriangle, text: "Overdue" },
  estimated: { tone: "outline", Icon: CircleDashed, text: "Estimate" },
  // Payslip checker results (spec)
  matched: { tone: "success", Icon: Equal, text: "Matched" },
  partial: { tone: "warning", Icon: CircleDashed, text: "Partially matched" },
  difference: { tone: "danger", Icon: AlertTriangle, text: "Difference found" },
  unverifiable: { tone: "neutral", Icon: HelpCircle, text: "Cannot verify" },
  plus: { tone: "gold", Icon: Sparkles, text: "Zero+" },
};

/** Status chip for shifts, pay and payslip results. `children` overrides the text. */
export function StatusChip({ status, children, className }) {
  const s = STATUS[status] || STATUS.completed;
  const Icon = s.Icon;
  return (
    <Badge tone={s.tone} icon={<Icon size={13} strokeWidth={2.4} aria-hidden="true" />} className={className}>
      {children || s.text}
    </Badge>
  );
}
