// Shifts saved on this device while offline, waiting to upload (ZC 121).
// Figures come from the finance engine, exactly as for saved shifts; they
// are not counted in totals until they upload.
import { CloudOff, CloudUpload, AlertTriangle, Trash2, Copy } from "lucide-react";
import { Card, Stack, Cluster, Button, Badge, MoneyDisplay } from "../ui";
import { pendingAsShift } from "../../features/shifts/pendingAsShift";
import { formatHours, formatShortDate } from "../../lib/format";

const times = (s) => (s.start && s.end ? `${s.start}–${s.end}` : "Times not set");

function statusLine({ syncing, offline, items, persistent }) {
  if (syncing) return "Uploading now…";
  if (offline) return "You're offline. These will upload automatically when you're back online.";
  if (items.some((i) => i.status === "pending" && i.lastError)) return "Couldn't upload yet. They're kept on this device and we'll keep trying.";
  if (!persistent) return "This browser can't store them on the device, so keep the app open until they upload.";
  return "Waiting to upload.";
}

function Row({ item, onKeepBoth, onDiscard, busy }) {
  const s = pendingAsShift(item);
  const conflict = item.status === "conflict";
  const other = item.conflictWith;
  return (
    <li className="zc-pending__item">
      <Stack gap={3}>
        <Stack gap={2}>
          <Cluster justify="space-between" align="flex-start" gap={3} style={{ flexWrap: "nowrap" }}>
            <Stack gap={1} style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 600 }}>
                {formatShortDate(s.date)} <span className="zc-num" style={{ whiteSpace: "nowrap" }}>· {times(s)}</span>
              </p>
              <span className="zc-text-muted" style={{ fontSize: "var(--zc-text-small)" }}>
                {s.employer || "No employer set"} · {formatHours(s.hours)} · before tax
              </span>
            </Stack>
            <MoneyDisplay amount={s.earnings} size="sm" />
          </Cluster>
          <div>
            {conflict ? <Badge tone="warning" icon={<AlertTriangle size={13} aria-hidden="true" />}>Needs your decision</Badge> : <Badge tone="neutral" icon={<CloudUpload size={13} aria-hidden="true" />}>Not uploaded</Badge>}
          </div>
        </Stack>
        {conflict ? (
          <Stack gap={3}>
            <p style={{ margin: 0, fontSize: "var(--zc-text-small)" }}>
              This overlaps a shift you already saved
              {other ? <> on {formatShortDate(other.date)}{other.start && other.end ? <span className="zc-num"> ({other.start}–{other.end}{other.employer ? `, ${other.employer}` : ""})</span> : null}</> : null}.
              Nothing has been changed. Keep both, or discard this offline copy.
            </p>
            <Cluster gap={2}>
              <Button size="sm" variant="secondary" iconLeft={<Copy size={16} aria-hidden="true" />} disabled={busy} onClick={() => onKeepBoth(item.id)}>Keep both</Button>
              <Button size="sm" variant="tertiary" className="zc-btn--danger-text" iconLeft={<Trash2 size={16} aria-hidden="true" />} disabled={busy} onClick={() => onDiscard(item.id)}>Discard offline copy</Button>
            </Cluster>
          </Stack>
        ) : (
          <div>
            <Button size="sm" variant="tertiary" className="zc-btn--danger-text" iconLeft={<Trash2 size={16} aria-hidden="true" />} disabled={busy} onClick={() => onDiscard(item.id)} style={{ marginLeft: "calc(-1 * var(--zc-space-3))" }}>
              Discard
            </Button>
          </div>
        )}
      </Stack>
    </li>
  );
}

/**
 * @param {object} props
 * @param {object} props.pending  useShiftData().pending
 * @param {boolean} props.offline
 */
export function PendingShifts({ pending, offline }) {
  const items = pending?.items || [];
  if (!items.length) return null;
  const conflicts = items.filter((i) => i.status === "conflict").length;
  return (
    <Card as="section" aria-labelledby="pending-title" className="zc-pending">
      <Stack gap={4}>
        <Cluster justify="space-between" gap={3}>
          <Cluster gap={2} style={{ flexWrap: "nowrap" }}>
            <CloudOff size={20} aria-hidden="true" style={{ color: "var(--zc-color-warning)", flex: "0 0 auto" }} />
            <h2 className="zc-h3" id="pending-title">
              {items.length} shift{items.length === 1 ? "" : "s"} saved on this device
            </h2>
          </Cluster>
          {!offline && items.some((i) => i.status === "pending") && (
            <Button size="sm" variant="outline" loading={pending.syncing} onClick={() => pending.sync()}>
              {pending.syncing ? "Uploading" : "Try now"}
            </Button>
          )}
        </Cluster>
        <p role="status" className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)" }}>
          {statusLine({ syncing: pending.syncing, offline, items, persistent: pending.persistent })}
          {conflicts > 0 && ` ${conflicts} need${conflicts === 1 ? "s" : ""} your decision.`}
          {" "}They aren't in your totals until they upload.
        </p>
        <ul className="zc-pending__list">
          {items.map((i) => (
            <Row key={i.id} item={i} busy={pending.syncing} onKeepBoth={pending.keepBoth} onDiscard={pending.discard} />
          ))}
        </ul>
      </Stack>
    </Card>
  );
}

/** Home: a short summary that links to Work. */
export function PendingSummary({ pending, offline, onOpen }) {
  const items = pending?.items || [];
  if (!items.length) return null;
  const conflicts = items.filter((i) => i.status === "conflict").length;
  return (
    <Card variant="warning" padding="compact" as="section" aria-label="Shifts waiting to upload">
      <Cluster justify="space-between" gap={3}>
        <p style={{ margin: 0, flex: "1 1 12rem" }}>
          <strong>{items.length} shift{items.length === 1 ? "" : "s"} not uploaded yet.</strong>{" "}
          {conflicts > 0 ? `${conflicts} need${conflicts === 1 ? "s" : ""} your decision.` : offline ? "They'll upload when you're back online." : pending.syncing ? "Uploading now…" : "We'll keep trying."}
        </p>
        <Button size="sm" variant="secondary" onClick={onOpen}>{conflicts > 0 ? "Review" : "View"}</Button>
      </Cluster>
    </Card>
  );
}
