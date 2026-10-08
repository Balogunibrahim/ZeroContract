// One shift's timesheet (ZC 180). Opened from the shift itself, so the shift
// is already known: Work → shift → View timesheet → Save as PDF. Exports
// contain ONLY this shift. Shows only details the shift really has; actual
// clock times appear only when they were recorded.
import { useState } from "react";
import { Printer, Download, Share2, MoonStar } from "lucide-react";
import { Sheet, Button, MoneyDisplay } from "../ui";
import { formatAmount, formatHours } from "../../lib/format";
import { shiftTimesheet, describeDifference, timesheetCSV, timesheetFileName } from "../../lib/finance/timesheet";
import { timesheetHTML, fullDate, printHTML, downloadText, shareText, canShareFiles } from "../../lib/timesheetDocument";

function Row({ label, children, note }) {
  return (
    <div className="zc-facts__row">
      <dt>{label}</dt>
      <dd className="zc-num">
        {children}
        {note && <span className="zc-facts__note">{note}</span>}
      </dd>
    </div>
  );
}

const span = (a, b) => (a && b ? `${a} → ${b}` : "Not set");

/**
 * @param {object} props
 * @param {object} props.shift       enriched shift
 * @param {string} props.today
 * @param {string} [props.workerName]
 * @param {() => void} props.onClose
 */
export default function ShiftTimesheet({ shift, today, workerName, onClose }) {
  const t = shiftTimesheet(shift, today);
  const [message, setMessage] = useState("");
  const [shareable] = useState(() => canShareFiles());
  const only = [shift];
  const csvName = timesheetFileName({ employer: t.employer, date: t.date, ext: "csv" });

  const savePDF = () => {
    setMessage("");
    printHTML(timesheetHTML({ shifts: only, today, workerName, single: true }), () => setMessage("Couldn't open the print dialog. Try again, or save a CSV instead."));
  };
  const saveCSV = () => downloadText(timesheetCSV(only, today), csvName);
  const share = async () => {
    const r = await shareText(timesheetCSV(only, today), csvName, "text/csv", `Shift timesheet ${fullDate(t.date)}`);
    if (r === "unsupported") setMessage("Sharing isn't available on this device. Save the CSV instead.");
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Shift timesheet"
      description={`${t.employer || "No employer"} · ${fullDate(t.date)}`}
      className="zc-dialog--form"
      footer={
        <>
          {message && <p className="zc-field__error" role="alert">{message}</p>}
          <Button block size="lg" iconLeft={<Printer size={18} aria-hidden="true" />} onClick={savePDF}>Save as PDF</Button>
          <div className="zc-dialog__actions-row">
            <Button variant="outline" iconLeft={<Download size={18} aria-hidden="true" />} onClick={saveCSV}>CSV</Button>
            {shareable && <Button variant="outline" iconLeft={<Share2 size={18} aria-hidden="true" />} onClick={share}>Share</Button>}
          </div>
        </>
      }
    >
      <div className="zc-shift-details">
        <div className="zc-shift-details__summary">
          <div>
            <MoneyDisplay amount={t.gross} size="xl" />
            <p className="zc-text-muted" style={{ margin: "2px 0 0", fontSize: "var(--zc-text-small)" }}>
              {formatHours(t.workedHours)} worked · gross, before tax
            </p>
          </div>
          <span className={`zc-timesheet-status${t.paid ? " zc-timesheet-status--paid" : ""}`}>{t.status}</span>
        </div>

        <dl className="zc-facts" aria-label="Timesheet">
          <Row label="Employer">{t.employer || "Not set"}</Row>
          <Row label="Date">{fullDate(t.date)}</Row>
          <Row label="Scheduled" note={t.scheduled.overnight ? <><MoonStar size={13} aria-hidden="true" /> Ends next day</> : null}>
            {span(t.scheduled.start, t.scheduled.end)}
          </Row>
          <Row label="Scheduled hours">{formatHours(t.scheduled.hours)}</Row>
          {t.actual && (
            <Row label="Actual" note={[describeDifference(t.difference.start, "start"), describeDifference(t.difference.end, "end")].filter(Boolean).join(" · ")}>
              {span(t.actual.start, t.actual.end)}
            </Row>
          )}
          {t.actual && <Row label="Actual hours">{formatHours(t.actual.hours)}</Row>}
          {t.breakMinutes && <Row label="Break">{formatHours(t.breakMinutes / 60)}</Row>}
          <Row label="Worked hours">{formatHours(t.workedHours)}</Row>
          <Row label="Hourly rate">{t.rate > 0 ? `${formatAmount(t.rate)}/h` : "Not set"}</Row>
          <Row label="Gross earnings">{formatAmount(t.gross)}</Row>
          {t.travel !== null && <Row label="Travel cost">{formatAmount(t.travel)}</Row>}
          {t.realHourlyRate !== null && <Row label="Real hourly rate" note="After travel, before tax">{`${formatAmount(t.realHourlyRate)}/h`}</Row>}
          <Row label="Payment status">{t.status}</Row>
          {t.notes && <Row label="Notes">{t.notes}</Row>}
        </dl>
        {!t.actual && (
          <p className="zc-field__hint">No clock in or out recorded. Edit the shift to add the times you actually worked.</p>
        )}
      </div>
    </Sheet>
  );
}
