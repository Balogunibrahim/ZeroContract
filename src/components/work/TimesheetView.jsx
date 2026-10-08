// Work → Timesheet (ZC 180). Today, this week or this month: hours worked,
// gross and real hourly rate, then each worked shift with View timesheet.
// "Export timesheet" opens the existing employer and period export.
import { useMemo, useState } from "react";
import { FileText, Download } from "lucide-react";
import { Sheet, Button, Chip, Metric } from "../ui";
import { formatAmount, formatHours, formatShortDate } from "../../lib/format";
import { timesheetPeriod, TIMESHEET_PERIODS } from "../../lib/finance/timesheet";

/**
 * @param {object} props
 * @param {Array}  props.shifts   enriched shifts
 * @param {string} props.today
 * @param {"Mon"|"Sun"} [props.weekStart]
 * @param {(shift) => void} props.onViewTimesheet
 * @param {() => void} props.onExport
 * @param {() => void} props.onClose
 */
export default function TimesheetView({ shifts, today, weekStart = "Mon", onViewTimesheet, onExport, onClose }) {
  const [period, setPeriod] = useState("week");
  const data = useMemo(() => timesheetPeriod(shifts, period, today, weekStart), [shifts, period, today, weekStart]);
  const label = TIMESHEET_PERIODS.find((p) => p.id === period).label.toLowerCase();

  return (
    <Sheet
      open
      onClose={onClose}
      title="Timesheet"
      description="What you worked, shift by shift."
      className="zc-dialog--form"
      footer={<Button block size="lg" variant="secondary" iconLeft={<Download size={18} aria-hidden="true" />} onClick={onExport}>Export by employer and period</Button>}
    >
      <div className="zc-timesheet">
        <div className="zc-chip-row" role="group" aria-label="Period">
          {TIMESHEET_PERIODS.map((p) => (
            <Chip key={p.id} pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</Chip>
          ))}
        </div>

        <div className="zc-timesheet__summary">
          <Metric label="Hours worked" value={formatHours(data.hours)} />
          <Metric label="Gross" value={formatAmount(data.gross)} />
          <Metric label="Real hourly rate" value={data.realRate === null ? "None yet" : `${formatAmount(data.realRate)}/h`} />
        </div>

        {data.shifts.length === 0 ? (
          <p className="zc-field__hint" role="status">No worked shifts {period === "today" ? "today" : label} yet.</p>
        ) : (
          <ul className="zc-timesheet__list" aria-label={`Worked shifts ${label}`}>
            {data.shifts.map((s) => (
              <li key={s.id} className="zc-timesheet__item">
                <div className="zc-timesheet__text">
                  <span className="zc-timesheet__title">{formatShortDate(s.date)}{s.employer ? ` · ${s.employer}` : ""}</span>
                  <span className="zc-timesheet__meta zc-num">
                    {s.actualStart && s.actualEnd ? `${s.actualStart}–${s.actualEnd} actual` : `${s.start}–${s.end}`} · {formatHours(s.hours)} · {formatAmount(s.earnings)}
                  </span>
                </div>
                <Button variant="outline" size="sm" iconLeft={<FileText size={16} aria-hidden="true" />} onClick={() => onViewTimesheet(s)} aria-label={`View timesheet for ${formatShortDate(s.date)}${s.employer ? `, ${s.employer}` : ""}`}>
                  View timesheet
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
