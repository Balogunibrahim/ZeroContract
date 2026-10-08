// Work (ZC 060): plan and understand work.
// List: Today, then Upcoming (soonest first), then recent Completed.
// Week: the seven days of a week with totals. Calendar: the month grid.
// Filtering stays simple: All, Upcoming, Unpaid, Paid, plus search.
import { useState, useMemo } from "react";
import { Plus, FileText, ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import CalendarView from "./CalendarView";
import TimesheetExport from "../components/TimesheetExport";
import TimesheetView from "../components/work/TimesheetView";
import ShiftRow from "../components/work/ShiftRow";
import { Page, Stack, Cluster, Grid, Card, Button, IconButton, Input, Metric, SectionHeader, EmptyState, Modal, StatusChip } from "../components/ui";
import { todayISO } from "../lib/finance/dates";
import { FILTERS, workSections, weekView } from "../lib/finance/work";
import { formatAmount, formatHours, formatShortDate } from "../lib/format";
import { downloadShiftICS } from "../utils/calendar";
import { PendingShifts } from "../components/work/PendingShifts";

const VIEWS = [
  { id: "list", label: "List" },
  { id: "week", label: "Week" },
  { id: "calendar", label: "Calendar" },
];
const COMPLETED_STEP = 10;

function Chip({ pressed, onClick, children }) {
  return (
    <button type="button" className="zc-chip" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

function rangeLabel(start, end) {
  const s = new Date(`${start}T12:00:00Z`);
  const e = new Date(`${end}T12:00:00Z`);
  const f = (d, o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${f(s, { day: "numeric" })} to ${f(e, { day: "numeric", month: "short" })}`
    : `${f(s, { day: "numeric", month: "short" })} to ${f(e, { day: "numeric", month: "short" })}`;
}

function Section({ id, title, count, children }) {
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} action={<span className="zc-text-muted zc-num" style={{ fontSize: "var(--zc-text-small)" }}>{count}</span>} />
      <ul className="zc-shift-list">{children}</ul>
    </section>
  );
}

export default function PlannerTab({ future, past, onEdit, onDelete, onTogglePaid, employers, profile, onAddShift, onViewTimesheet, initialView = "list", pending = null, offline = false }) {
  const weekStart = profile?.settings?.weekStart || "Mon";
  const today = todayISO();
  const [view, setView] = useState(initialView);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [completedLimit, setCompletedLimit] = useState(COMPLETED_STEP);
  const [weekOffset, setWeekOffset] = useState(0);
  const [showTimesheet, setShowTimesheet] = useState(false); // ZC 180: today / week / month view
  const [showExport, setShowExport] = useState(false); // employer and period export
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false); // ZC 131: busy until the shift is gone
  const confirmDeleteNow = async () => {
    setDeleting(true);
    await onDelete(confirmDelete.id);
    setDeleting(false);
    setConfirmDelete(null);
  };

  const allShifts = useMemo(() => [...future, ...past], [future, past]);
  const sections = useMemo(() => workSections(allShifts, today, { filter, query, completedLimit }), [allShifts, today, filter, query, completedLimit]);
  const week = useMemo(() => weekView(allShifts, today, weekStart, weekOffset), [allShifts, today, weekStart, weekOffset]);

  const rowProps = {
    today,
    onEdit,
    onTogglePaid,
    onDelete: (s) => setConfirmDelete(s),
    onReminder: (s) => downloadShiftICS(s, s.employer || "Shift"),
  };
  const filtering = filter !== "all" || query.trim() !== "";

  return (
    <Page size="narrow">
      <header className="zc-section-header" style={{ marginBottom: "var(--zc-space-5)" }}>
        <div className="zc-section-header__text">
          <p className="zc-eyebrow">Shifts and calendar</p>
          <h1 className="zc-h1">Work</h1>
        </div>
        {onAddShift && (
          <Button onClick={onAddShift} iconLeft={<Plus size={18} aria-hidden="true" />} style={{ whiteSpace: "nowrap", flex: "0 0 auto" }}>Add shift</Button>
        )}
      </header>

      <Stack gap={5}>
        <PendingShifts pending={pending} offline={offline} />
        <Cluster justify="space-between" gap={2}>
          <div className="zc-chip-row" role="group" aria-label="View">
            {VIEWS.map((v) => (
              <Chip key={v.id} pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</Chip>
            ))}
          </div>
          <Button variant="tertiary" size="sm" iconLeft={<FileText size={16} aria-hidden="true" />} onClick={() => setShowTimesheet(true)}>
            Timesheet
          </Button>
        </Cluster>

        {allShifts.length === 0 && !pending?.items?.length && view !== "calendar" ? (
          <EmptyState
            icon={<CalendarDays size={26} />}
            title="No shifts yet"
            description="Add your first shift to plan your week and see what you'll earn."
            action={onAddShift && <Button onClick={onAddShift} iconLeft={<Plus size={18} aria-hidden="true" />}>Add shift</Button>}
          />
        ) : view === "calendar" ? (
          <Stack gap={4}>
            {allShifts.length === 0 && !pending?.items?.length && (
              <Card variant="tint" padding="compact" as="section" aria-label="No shifts yet">
                <Cluster justify="space-between" gap={3}>
                  <p style={{ margin: 0, flex: "1 1 12rem" }}>No shifts yet. Add one and it appears on its day, with what you'll earn.</p>
                  {onAddShift && <Button size="sm" onClick={onAddShift} iconLeft={<Plus size={16} aria-hidden="true" />}>Add shift</Button>}
                </Cluster>
              </Card>
            )}
            <CalendarView shifts={allShifts} onEdit={onEdit} onDelete={(id) => setConfirmDelete(allShifts.find((s) => s.id === id) || { id })} weekStart={weekStart} />
          </Stack>
        ) : view === "week" ? (
          <Stack gap={5}>
            <Cluster justify="space-between" gap={2} style={{ flexWrap: "nowrap" }}>
              <IconButton label="Previous week" onClick={() => setWeekOffset((o) => o - 1)}>
                <ChevronLeft size={20} aria-hidden="true" />
              </IconButton>
              <div style={{ textAlign: "center", minWidth: 0 }}>
                <p className="zc-h3 zc-num" style={{ margin: 0 }} aria-live="polite">{rangeLabel(week.start, week.end)}</p>
                {week.isCurrent ? (
                  <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)" }}>This week</p>
                ) : (
                  <Button variant="tertiary" size="sm" onClick={() => setWeekOffset(0)}>Back to this week</Button>
                )}
              </div>
              <IconButton label="Next week" onClick={() => setWeekOffset((o) => o + 1)}>
                <ChevronRight size={20} aria-hidden="true" />
              </IconButton>
            </Cluster>
            <Grid cols={3} gap={3} className="zc-week-totals">
              <Metric label={week.totals.count === 1 ? "shift" : "shifts"} value={String(week.totals.count)} />
              <Metric label="hours" value={formatHours(week.totals.hours)} />
              <Metric label="est. gross" value={formatAmount(week.totals.gross)} />
            </Grid>
            <ol className="zc-week">
              {week.days.map((d) => (
                <li key={d.date} className={d.isToday ? "zc-week__day zc-week__day--today" : "zc-week__day"}>
                  <div className="zc-week__head">
                    <h2 className="zc-week__label">{formatShortDate(d.date)}</h2>
                    {d.isToday && <StatusChip status="today" />}
                  </div>
                  {d.shifts.length ? (
                    <ul className="zc-shift-list">
                      {d.shifts.map((s) => <ShiftRow key={s.id} shift={s} showDate={false} {...rowProps} />)}
                    </ul>
                  ) : (
                    <p className="zc-week__empty">No shifts</p>
                  )}
                </li>
              ))}
            </ol>
          </Stack>
        ) : (
          <Stack gap={5}>
            <Stack gap={3}>
              <Input
                type="search"
                label="Search shifts"
                className="zc-visually-hidden-label"
                placeholder="Search employer, notes or date"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setCompletedLimit(COMPLETED_STEP); }}
              />
              <div className="zc-chip-row" role="group" aria-label="Filter shifts">
                {FILTERS.map((f) => (
                  <Chip key={f.id} pressed={filter === f.id} onClick={() => { setFilter(f.id); setCompletedLimit(COMPLETED_STEP); }}>{f.label}</Chip>
                ))}
              </div>
              <p className="zc-text-muted zc-num" style={{ margin: 0, fontSize: "var(--zc-text-small)" }} aria-live="polite">
                {sections.totals.count} shift{sections.totals.count === 1 ? "" : "s"} · {formatHours(sections.totals.hours)} · {formatAmount(sections.totals.gross)} before tax
              </p>
            </Stack>

            {sections.total === 0 ? (
              <EmptyState
                title="No shifts match"
                description={filtering ? "Try a different filter or search." : "Nothing to show yet."}
                action={filtering && <Button variant="outline" onClick={() => { setFilter("all"); setQuery(""); }}>Show all shifts</Button>}
              />
            ) : (
              <>
                {sections.today.length > 0 && (
                  <Section id="work-today" title="Today" count={sections.today.length}>
                    {sections.today.map((s) => <ShiftRow key={s.id} shift={s} {...rowProps} />)}
                  </Section>
                )}
                {sections.upcoming.length > 0 && (
                  <Section id="work-upcoming" title="Upcoming" count={sections.upcoming.length}>
                    {sections.upcoming.map((s) => <ShiftRow key={s.id} shift={s} {...rowProps} />)}
                  </Section>
                )}
                {sections.completed.length > 0 && (
                  <Section id="work-completed" title="Completed" count={sections.completed.length + sections.hiddenCompleted}>
                    {sections.completed.map((s) => <ShiftRow key={s.id} shift={s} {...rowProps} />)}
                  </Section>
                )}
                {sections.hiddenCompleted > 0 && (
                  <Button variant="outline" block onClick={() => setCompletedLimit((n) => n + COMPLETED_STEP)}>
                    Show older shifts ({sections.hiddenCompleted})
                  </Button>
                )}
              </>
            )}
          </Stack>
        )}
      </Stack>

      {showTimesheet && (
        <TimesheetView
          shifts={allShifts}
          today={today}
          weekStart={weekStart}
          onClose={() => setShowTimesheet(false)}
          onViewTimesheet={(s) => { setShowTimesheet(false); onViewTimesheet?.(s); }}
          onExport={() => { setShowTimesheet(false); setShowExport(true); }}
        />
      )}
      {showExport && (
        <TimesheetExport shifts={allShifts} employers={employers || []} profile={profile} onClose={() => setShowExport(false)} />
      )}

      <Modal
        open={!!confirmDelete}
        onClose={() => !deleting && setConfirmDelete(null)}
        title="Delete this shift?"
        description={confirmDelete?.date
          ? `${formatShortDate(confirmDelete.date)}${confirmDelete.employer ? `, ${confirmDelete.employer}` : ""}${confirmDelete.start ? `, ${confirmDelete.start}–${confirmDelete.end}` : ""}. This can't be undone.`
          : "This can't be undone."}
        footer={
          <>
            <Button block variant="danger" loading={deleting} onClick={confirmDeleteNow}>{deleting ? "Deleting…" : "Delete shift"}</Button>
            <Button block variant="tertiary" disabled={deleting} onClick={() => setConfirmDelete(null)}>Keep it</Button>
          </>
        }
      />
    </Page>
  );
}
