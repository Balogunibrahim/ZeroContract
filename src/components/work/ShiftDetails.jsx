// Single shift details (ZC 061).
// Shows time, hours, gross, travel, real hourly rate, payday and payment
// status. Mark paid and Edit are the obvious actions; delete asks first.
import { useState } from "react";
import { Check, Pencil, MoonStar, FileText } from "lucide-react";
import { Sheet, Button, StatusChip, MoneyDisplay } from "../ui";
import { formatAmount, formatHours, formatShortDate, formatLongDate } from "../../lib/format";
import { realHourlyRate } from "../../lib/finance/shifts";
import { isOvernight } from "../../lib/finance/home";
import { shiftStatus } from "../../lib/finance/work";
import { shiftTimesheet, describeDifference } from "../../lib/finance/timesheet";

const MODE_LABEL = { driving: "Drive", transit: "Bus or train", walking: "Walk" };

const PAYMENT_TEXT = {
  paid: "Marked as paid",
  overdue: "Unpaid, payday has passed",
  unpaid: "Unpaid",
  today: "Not worked yet",
  upcoming: "Not worked yet",
};

function Row({ label, children }) {
  return (
    <div className="zc-facts__row">
      <dt>{label}</dt>
      <dd className="zc-num">{children}</dd>
    </div>
  );
}

/**
 * @param {object} props
 * @param {object} props.shift   enriched shift
 * @param {string} props.today
 */
export default function ShiftDetails({ shift, today, onClose, onEdit, onTogglePaid, onDelete, onViewTimesheet, busy = false }) {
  const [confirming, setConfirming] = useState(false);
  const status = shiftStatus(shift, today);
  const completed = shift.date < today;
  const travel = Number(shift.travelCost) || 0;
  const real = shift.hours > 0 ? realHourlyRate(shift.earnings, travel, shift.hours) : null;
  const times = shift.start && shift.end ? `${shift.start}–${shift.end}` : "Not set";
  // ZC 175: scheduled against what actually happened, when it was recorded.
  const ts = shiftTimesheet(shift, today);
  const worked = completed || !!ts.actual;

  const footer = confirming ? (
    <>
      <p className="zc-dialog__desc" style={{ margin: 0 }} role="alert">Delete this shift? This can't be undone.</p>
      <Button block variant="danger" loading={busy} onClick={() => onDelete(shift)}>{busy ? "Deleting…" : "Delete shift"}</Button>
      <Button block variant="tertiary" disabled={busy} onClick={() => setConfirming(false)}>Keep it</Button>
    </>
  ) : (
    <>
      {completed && !shift.paid ? (
        <Button block size="lg" raised loading={busy} iconLeft={<Check size={20} aria-hidden="true" />} onClick={() => onTogglePaid(shift)}>
          Mark as paid
        </Button>
      ) : (
        <Button block size="lg" iconLeft={<Pencil size={18} aria-hidden="true" />} onClick={() => onEdit(shift)}>
          Edit shift
        </Button>
      )}
      <div className="zc-dialog__actions-row">
        {completed && !shift.paid && (
          <Button variant="outline" iconLeft={<Pencil size={18} aria-hidden="true" />} onClick={() => onEdit(shift)}>Edit shift</Button>
        )}
        {shift.paid && (
          <Button variant="outline" loading={busy} onClick={() => onTogglePaid(shift)}>Mark as unpaid</Button>
        )}
        {worked && onViewTimesheet && (
          <Button variant="outline" iconLeft={<FileText size={18} aria-hidden="true" />} onClick={() => onViewTimesheet(shift)}>View timesheet</Button>
        )}
        <Button variant="tertiary" className="zc-btn--danger-text" onClick={() => setConfirming(true)}>Delete shift</Button>
      </div>
    </>
  );

  return (
    <Sheet open onClose={onClose} title={formatLongDate(shift.date)} description={shift.employer || "No employer"} footer={footer} className="zc-dialog--form">
      <div className="zc-shift-details">
        <div className="zc-shift-details__summary">
          <div>
            <MoneyDisplay amount={shift.earnings} size="xl" />
            <p className="zc-text-muted" style={{ margin: "2px 0 0", fontSize: "var(--zc-text-small)" }}>Gross, before tax</p>
          </div>
          <StatusChip status={status} />
        </div>

        <dl className="zc-facts">
          <Row label={ts.actual ? "Scheduled" : "Time"}>
            {times}
            {isOvernight(shift) && (
              <span className="zc-facts__note"><MoonStar size={13} aria-hidden="true" /> Ends next day</span>
            )}
          </Row>
          {ts.actual && (
            <Row label="Actual">
              {`${ts.actual.start}–${ts.actual.end}`}
              {ts.actual.overnight && <span className="zc-facts__note"><MoonStar size={13} aria-hidden="true" /> Ends next day</span>}
            </Row>
          )}
          {ts.actual && (
            <Row label="Difference">
              {describeDifference(ts.difference.start, "start")}
              <span className="zc-facts__note">{describeDifference(ts.difference.end, "end")}</span>
            </Row>
          )}
          {ts.breakMinutes && <Row label="Break">{formatHours(ts.breakMinutes / 60)}</Row>}
          <Row label={ts.actual || ts.breakMinutes ? "Worked" : "Hours"}>{shift.hours > 0 ? formatHours(shift.hours) : "Not set"}</Row>
          <Row label="Hourly rate">{shift.rate > 0 ? `${formatAmount(shift.rate)}/h` : "Not set"}</Row>
          <Row label="Gross">{formatAmount(shift.earnings)}</Row>
          <Row label="Travel">
            {travel > 0 ? formatAmount(travel) : "None"}
            {travel > 0 && (shift.travelMode || shift.distanceKm) && (
              <span className="zc-facts__note">
                {[MODE_LABEL[shift.travelMode], shift.distanceKm ? `${shift.distanceKm} km each way` : null].filter(Boolean).join(", ")}
              </span>
            )}
          </Row>
          <Row label="Real hourly rate">
            {real === null ? "Not available" : `${formatAmount(real)}/h`}
            {real !== null && <span className="zc-facts__note">{travel > 0 ? "After travel" : "No travel to take off"}</span>}
          </Row>
          <Row label="Payday">{shift.payday ? formatShortDate(shift.payday) : "Not set"}</Row>
          <Row label="Payment">{PAYMENT_TEXT[status]}</Row>
          {shift.workAddress && <Row label="Workplace">{shift.workAddress}</Row>}
          {shift.notes && <Row label="Notes">{shift.notes}</Row>}
        </dl>
      </div>
    </Sheet>
  );
}
