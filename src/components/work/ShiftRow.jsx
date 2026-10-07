// One shift in the Work list or week view (ZC 060).
// Shows date, time range, employer, hours, estimated gross and status.
// Status is carried by a chip with an icon and words, plus a coloured edge,
// so it never depends on colour alone.
import { CalendarPlus, Trash2, MoonStar } from "lucide-react";
import { Button, IconButton, StatusChip, MoneyDisplay } from "../ui";
import { formatHours, formatShortDate } from "../../lib/format";
import { isOvernight } from "../../lib/finance/home";
import { shiftStatus } from "../../lib/finance/work";

function dateParts(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  const opt = (o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return { weekday: opt({ weekday: "short" }), day: opt({ day: "numeric" }), month: opt({ month: "short" }) };
}

function payHint(shift, status) {
  if (!shift.payday || status === "paid") return null;
  if (status === "overdue") return `Pay was due ${formatShortDate(shift.payday)}`;
  return `Pays ${formatShortDate(shift.payday)}`;
}

/**
 * @param {object} props
 * @param {object} props.shift     enriched shift
 * @param {string} props.today
 * @param {boolean} [props.showDate=true]  hide the date block inside a day group (week view)
 */
export default function ShiftRow({ shift, today, showDate = true, onEdit, onTogglePaid, onDelete, onReminder }) {
  const status = shiftStatus(shift, today);
  const completed = shift.date < today;
  const { weekday, day, month } = dateParts(shift.date);
  const times = shift.start && shift.end ? `${shift.start}–${shift.end}` : "Times not set";
  const hint = payHint(shift, status);
  const label = `${formatShortDate(shift.date)}, ${shift.employer || "no employer"}, ${times}. View details`;

  return (
    <li className={`zc-shift-row zc-shift-row--${status}`}>
      <button type="button" className="zc-shift-row__main" onClick={() => onEdit(shift)} aria-label={label}>
        {showDate && (
          <span className="zc-shift-row__date" aria-hidden="true">
            <span className="zc-shift-row__weekday">{weekday}</span>
            <span className="zc-shift-row__day zc-num">{day}</span>
            <span className="zc-shift-row__month">{month}</span>
          </span>
        )}
        <span className="zc-shift-row__body">
          <span className="zc-shift-row__title">{shift.employer || "No employer"}</span>
          <span className="zc-shift-row__meta zc-num">
            {times}
            {shift.hours > 0 && <> · {formatHours(shift.hours)}</>}
            {isOvernight(shift) && (
              <span className="zc-shift-row__overnight"><MoonStar size={12} aria-hidden="true" /> next day</span>
            )}
          </span>
          <span className="zc-shift-row__status">
            <StatusChip status={status} />
            {hint && <span className="zc-shift-row__hint">{hint}</span>}
          </span>
          {shift.notes && <span className="zc-shift-row__notes">{shift.notes}</span>}
        </span>
        <span className="zc-shift-row__amount">
          <MoneyDisplay amount={shift.earnings} size="md" />
          <span className="zc-shift-row__amount-label">{status === "paid" ? "paid" : "est. gross"}</span>
        </span>
      </button>
      <div className="zc-shift-row__actions">
        {completed && !shift.paid && (
          <Button size="sm" variant="secondary" onClick={() => onTogglePaid(shift)}>Mark paid</Button>
        )}
        {shift.paid && (
          <Button size="sm" variant="tertiary" onClick={() => onTogglePaid(shift)}>Mark unpaid</Button>
        )}
        {!completed && onReminder && (
          <IconButton label="Add a reminder to your calendar" variant="ghost" onClick={() => onReminder(shift)}>
            <CalendarPlus size={18} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label="Delete shift" variant="ghost" onClick={() => onDelete(shift)}>
          <Trash2 size={18} aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  );
}
