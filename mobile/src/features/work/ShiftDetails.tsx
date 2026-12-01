// Single shift details (web components/work/ShiftDetails.jsx): time, hours,
// gross, travel, real hourly rate, payday and payment status. Mark paid and
// Edit are the obvious actions; delete asks first.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Check, Pencil } from "lucide-react-native";
import { AppText, Button, MoneyDisplay, Sheet, StatusChip, type Status } from "@/components/ui";
import { describeDifference, formatAmount, formatHours, formatLongDate, formatShortDate, isOvernight, realHourlyRate, shiftStatus, shiftTimesheet } from "@/shared";
import type { Shift } from "@/data/DataProvider";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const MODE_LABEL: Record<string, string> = { driving: "Drive", transit: "Bus or train", walking: "Walk" };
const PAYMENT_TEXT: Record<string, string> = {
  paid: "Marked as paid",
  overdue: "Unpaid, payday has passed",
  unpaid: "Unpaid",
  today: "Not worked yet",
  upcoming: "Not worked yet",
};

type Timesheet = {
  actual: { start: string; end: string; overnight: boolean } | null;
  difference: { start: number; end: number };
  breakMinutes: number | null;
};

function Row({ label, value, note }: { label: string; value: string; note?: string | null }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]} accessible accessibilityLabel={[label, value, note].filter(Boolean).join(", ")}>
      <AppText variant="small" muted style={styles.label}>{label}</AppText>
      <View style={styles.value}>
        <AppText style={styles.valueText}>{value}</AppText>
        {note ? <AppText variant="small" muted style={styles.valueText}>{note}</AppText> : null}
      </View>
    </View>
  );
}

export function ShiftDetails({
  shift,
  today,
  busy,
  onClose,
  onEdit,
  onTogglePaid,
  onDelete,
}: {
  shift: Shift;
  today: string;
  busy: boolean;
  onClose: () => void;
  onEdit: (s: Shift) => void;
  onTogglePaid: (s: Shift) => void;
  onDelete: (s: Shift) => void;
}) {
  const { colors } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const status = shiftStatus(shift, today) as Status;
  const completed = shift.date < today;
  const travel = Number(shift.travelCost) || 0;
  const real = shift.hours > 0 ? (realHourlyRate(shift.earnings, travel, shift.hours) as number) : null;
  const times = shift.start && shift.end ? `${shift.start}–${shift.end}` : "Not set";
  const ts = shiftTimesheet(shift, today) as Timesheet;
  const mode = typeof shift.travelMode === "string" ? MODE_LABEL[shift.travelMode] : undefined;
  const distance = shift.distanceKm ? `${String(shift.distanceKm)} km each way` : null;
  const payday = typeof shift.payday === "string" ? shift.payday : "";
  const address = typeof shift.workAddress === "string" ? shift.workAddress : "";
  const notes = typeof shift.notes === "string" ? shift.notes : "";

  const footer = confirming ? (
    <View style={styles.footer}>
      <AppText accessibilityRole="alert">{"Delete this shift? This can't be undone."}</AppText>
      <Button block variant="danger" loading={busy} onPress={() => onDelete(shift)}>{busy ? "Deleting…" : "Delete shift"}</Button>
      <Button block variant="tertiary" disabled={busy} onPress={() => setConfirming(false)}>Keep it</Button>
    </View>
  ) : (
    <View style={styles.footer}>
      {completed && !shift.paid ? (
        <Button block size="lg" raised loading={busy} iconLeft={<Check size={20} color={colors.onAccent} />} onPress={() => onTogglePaid(shift)}>
          Mark as paid
        </Button>
      ) : (
        <Button block size="lg" iconLeft={<Pencil size={18} color={colors.onAccent} />} onPress={() => onEdit(shift)}>
          Edit shift
        </Button>
      )}
      {completed && !shift.paid ? (
        <Button block variant="outline" iconLeft={<Pencil size={18} color={colors.accentText} />} onPress={() => onEdit(shift)}>Edit shift</Button>
      ) : null}
      {shift.paid ? <Button block variant="outline" loading={busy} onPress={() => onTogglePaid(shift)}>Mark as unpaid</Button> : null}
      <Button block variant="dangerText" onPress={() => setConfirming(true)}>Delete shift</Button>
    </View>
  );

  return (
    <Sheet open onClose={onClose} title={`${formatLongDate(shift.date)}${shift.date.slice(0, 4) !== today.slice(0, 4) ? ` ${shift.date.slice(0, 4)}` : ""}`} description={shift.employer || "No employer"} footer={footer}>
      <View style={styles.summary}>
        <View>
          <MoneyDisplay amount={shift.earnings} size="xl" />
          <AppText variant="small" muted>Gross, before tax</AppText>
        </View>
        <StatusChip status={status} />
      </View>
      <View>
        <Row label={ts.actual ? "Scheduled" : "Time"} value={times} note={isOvernight(shift) ? "Ends next day" : null} />
        {ts.actual ? <Row label="Actual" value={`${ts.actual.start}–${ts.actual.end}`} note={ts.actual.overnight ? "Ends next day" : null} /> : null}
        {ts.actual ? (
          <Row label="Difference" value={describeDifference(ts.difference.start, "start") ?? ""} note={describeDifference(ts.difference.end, "end")} />
        ) : null}
        {ts.breakMinutes ? <Row label="Break" value={formatHours(ts.breakMinutes / 60)} /> : null}
        <Row label={ts.actual || ts.breakMinutes ? "Worked" : "Hours"} value={shift.hours > 0 ? formatHours(shift.hours) : "Not set"} />
        <Row label="Hourly rate" value={shift.rate > 0 ? `${formatAmount(shift.rate)}/h` : "Not set"} />
        <Row label="Gross" value={formatAmount(shift.earnings)} />
        <Row
          label="Travel"
          value={travel > 0 ? formatAmount(travel) : "None"}
          note={travel > 0 && (mode || distance) ? [mode, distance].filter(Boolean).join(", ") : null}
        />
        <Row
          label="Real hourly rate"
          value={real === null ? "Not available" : `${formatAmount(real)}/h`}
          note={real === null ? null : travel > 0 ? "After travel" : "No travel to take off"}
        />
        <Row label="Payday" value={payday ? formatShortDate(payday) : "Not set"} />
        <Row label="Payment" value={PAYMENT_TEXT[status] ?? ""} />
        {address ? <Row label="Workplace" value={address} /> : null}
        {notes ? <Row label="Notes" value={notes} /> : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: space[4] },
  row: { flexDirection: "row", paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth, gap: space[3] },
  label: { width: 120 },
  value: { flex: 1, alignItems: "flex-end" },
  valueText: { textAlign: "right", fontFamily: fonts.bodyMedium },
  footer: { gap: space[2] },
});
