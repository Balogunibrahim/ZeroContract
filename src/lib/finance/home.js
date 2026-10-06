// Home screen data (ZC 040). Pure functions over enriched shifts, so every
// number on Home comes from recorded data and is tested.
import { todayISO, daysBetween } from "./dates";
import { formatAmount, formatHours, formatShortDate, formatWeekday } from "../format";

const round2 = (n) => Math.round(n * 100) / 100;
const londonClockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** UK date and minutes past midnight for `now`. */
export function londonClock(now = new Date()) {
  const [h, m] = londonClockFmt.format(now).split(":").map(Number);
  return { date: todayISO(now), minutes: h * 60 + m };
}

/** "YYYY-MM-DD" + n days. */
export function addDaysISO(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

const toMinutes = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** True when a shift's end time is earlier than its start (runs past midnight). */
export function isOvernight(shift) {
  const s = toMinutes(shift.start);
  const e = toMinutes(shift.end);
  return s !== null && e !== null && e < s;
}

/** When a shift ends, as { date, minutes }; overnight shifts end the next day. */
function shiftEnd(shift) {
  const e = toMinutes(shift.end);
  if (e === null) return { date: shift.date, minutes: 24 * 60 }; // no times: lasts the day
  return { date: isOvernight(shift) ? addDaysISO(shift.date, 1) : shift.date, minutes: e };
}

/**
 * The next shift that hasn't finished yet. A shift earlier today that has
 * already ended is skipped; one in progress (including overnight from
 * yesterday) still counts. `enriched` must be sorted (enrichShifts).
 */
export function nextUpcomingShift(enriched, clock) {
  return enriched.find((s) => {
    const end = shiftEnd(s);
    return end.date > clock.date || (end.date === clock.date && end.minutes > clock.minutes);
  }) || null;
}

/** "Today" | "Tomorrow" | "Thursday" (within a week) | "Thu 15 Oct". */
export function dayLabel(iso, today) {
  const d = daysBetween(today, iso);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d > 1 && d < 7) return formatWeekday(iso);
  return formatShortDate(iso);
}

/** The week containing `today`. weekStart: "Mon" (default) | "Sun". */
export function weekRange(today, weekStart = "Mon") {
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const back = weekStart === "Sun" ? dow : (dow + 6) % 7;
  const start = addDaysISO(today, -back);
  return { start, end: addDaysISO(start, 6) };
}

/**
 * This week's money. "Worked" = shifts dated before today (matches the rest
 * of the app); "scheduled" = today onwards within the week.
 * realRate is (earned − travel) ÷ hours, or null with no hours worked.
 */
export function weekSummary(enriched, today, weekStart = "Mon") {
  const range = weekRange(today, weekStart);
  const inWeek = enriched.filter((s) => s.date >= range.start && s.date <= range.end);
  const worked = inWeek.filter((s) => s.date < today);
  const scheduled = inWeek.filter((s) => s.date >= today);
  const earned = round2(worked.reduce((n, s) => n + (s.earnings || 0), 0));
  const hours = round2(worked.reduce((n, s) => n + (s.hours || 0), 0));
  const travel = round2(worked.reduce((n, s) => n + (s.travelCost || 0), 0));
  return {
    ...range,
    earned,
    hours,
    travel,
    workedCount: worked.length,
    realRate: hours > 0 ? round2((earned - travel) / hours) : null,
    scheduledEarnings: round2(scheduled.reduce((n, s) => n + (s.earnings || 0), 0)),
    scheduledCount: scheduled.length,
  };
}

/** Completed shifts (before today) not yet marked paid. */
export function unpaidSummary(enriched, today) {
  const unpaid = enriched.filter((s) => !s.paid && s.date < today);
  return {
    count: unpaid.length,
    amount: round2(unpaid.reduce((n, s) => n + (s.earnings || 0), 0)),
    shifts: unpaid,
  };
}

/** "Good morning" before 12:00, "Good afternoon" before 18:00, else evening. */
export function greetingFor(minutes) {
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 18 * 60) return "Good afternoon";
  return "Good evening";
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "today" | "tomorrow" | "on Thursday" | "on Thu 15 Oct", for sentences. */
export function whenPhrase(iso, today) {
  const label = dayLabel(iso, today);
  if (label === "Today" || label === "Tomorrow") return label.toLowerCase();
  return `on ${label}`;
}

/**
 * One useful, deterministic insight for "Zero says" (no AI call, no cost).
 * Priority: pay past its payday → unpaid shifts → payday within a week →
 * nothing planned → travel eating into pay → what's scheduled → ask Zero.
 * Wording is neutral: it reports what the records show, never blames.
 * action.target: "planner" | "money" | "travel" | "zero" | "addShift".
 */
export function homeInsight({ enriched, today, next, week, unpaid }) {
  const overdue = unpaid.shifts.filter((s) => s.payday && s.payday < today);
  if (overdue.length) {
    const payday = overdue.map((s) => s.payday).sort()[0];
    const group = overdue.filter((s) => s.payday === payday);
    const employers = [...new Set(group.map((s) => s.employer).filter(Boolean))];
    const amount = round2(group.reduce((n, s) => n + s.earnings, 0));
    return {
      id: "overdue",
      tone: "warning",
      text: `${formatAmount(amount)}${employers.length === 1 ? ` from ${employers[0]}` : ""} was due on ${formatShortDate(payday)} and is still marked unpaid.`,
      action: { label: "Review unpaid shifts", target: "planner" },
    };
  }
  if (unpaid.count > 0) {
    return {
      id: "unpaid",
      tone: "warning",
      text: `You have ${formatAmount(unpaid.amount)} from ${plural(unpaid.count, "completed shift")} still marked unpaid.`,
      action: { label: "Review shifts", target: "planner" },
    };
  }
  const upcomingPaydays = enriched.filter((s) => !s.paid && s.payday && s.payday >= today && daysBetween(today, s.payday) <= 7);
  if (upcomingPaydays.length) {
    const payday = upcomingPaydays.map((s) => s.payday).sort()[0];
    const group = upcomingPaydays.filter((s) => s.payday === payday);
    const amount = round2(group.reduce((n, s) => n + s.earnings, 0));
    return {
      id: "payday",
      tone: "info",
      text: `Payday ${whenPhrase(payday, today).startsWith("on ") ? whenPhrase(payday, today) : `is ${whenPhrase(payday, today)}`}: ${formatAmount(amount)} expected from ${plural(group.length, "shift")}.`,
      action: { label: "See money", target: "money" },
    };
  }
  if (!next) {
    return {
      id: "no-shifts",
      tone: "info",
      text: "No shifts planned yet. Add your next shift to see what you'll earn.",
      action: { label: "Add shift", target: "addShift" },
    };
  }
  if (week.earned > 0 && week.travel / week.earned >= 0.15) {
    return {
      id: "travel",
      tone: "info",
      text: `Travel took ${Math.round((week.travel / week.earned) * 100)}% of what you earned this week (${formatAmount(week.travel)}).`,
      action: { label: "See travel", target: "travel" },
    };
  }
  if (week.scheduledCount > 0) {
    return {
      id: "scheduled",
      tone: "info",
      text: `${formatAmount(week.scheduledEarnings)} more is scheduled this week across ${plural(week.scheduledCount, "shift")}.`,
      action: { label: "Ask Zero", target: "zero" },
    };
  }
  return {
    id: "ask",
    tone: "info",
    text: `Your next shift is ${whenPhrase(next.date, today)}, worth ${formatAmount(next.earnings)} before tax (${formatHours(next.hours)}).`,
    action: { label: "Ask Zero", target: "zero" },
  };
}
