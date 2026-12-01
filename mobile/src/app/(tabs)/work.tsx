// Work (web src/tabs/PlannerTab.jsx and useShiftEditor.js): plan and
// understand work. List: Today, Upcoming (soonest first), then Completed.
// Week: the seven days of a week with totals. Filters: All, Upcoming,
// Unpaid, Paid, plus search. Changes go through the shared shift store.
//
// Home opens this screen with ?add=<stamp> (Add shift) or ?shift=<id> (View shift).
import { useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react-native";
import { AppText, Button, ChipGroup, EmptyState, ErrorState, IconButton, Input, Metric, MetricRow, PageHeader, Screen, SectionHeader, Skeleton, StatusChip, useToast } from "@/components/ui";
import { useUserData, type ChangeResult, type Shift } from "@/data/DataProvider";
import * as haptics from "@/lib/haptics";
import { FILTERS, formatAmount, formatHours, formatShortDate, londonClock, newId, weekView, workSections } from "@/shared";
import { ShiftRow } from "@/features/work/ShiftRow";
import { CalendarView } from "@/features/work/CalendarView";
import { ShiftDetails } from "@/features/work/ShiftDetails";
import { ShiftForm, type ShiftFormValues } from "@/features/work/ShiftForm";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const VIEWS = [
  { id: "list", label: "List" },
  { id: "week", label: "Week" },
  { id: "calendar", label: "Calendar" },
] as const;
const COMPLETED_STEP = 10;
const REFRESH_ERROR = "Couldn't refresh your shifts. Your change was saved; check your connection.";
const SAVE_ERROR = "Couldn't save your shift. Check your connection and try again.";

type Sections = { today: Shift[]; upcoming: Shift[]; completed: Shift[]; hiddenCompleted: number; total: number; totals: { count: number; hours: number; gross: number } };
type Week = { start: string; end: string; isCurrent: boolean; days: { date: string; isToday: boolean; shifts: Shift[] }[]; totals: { count: number; hours: number; gross: number } };

function rangeLabel(start: string, end: string) {
  const s = new Date(`${start}T12:00:00Z`);
  const e = new Date(`${end}T12:00:00Z`);
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${f(s, { day: "numeric" })} to ${f(e, { day: "numeric", month: "short" })}`
    : `${f(s, { day: "numeric", month: "short" })} to ${f(e, { day: "numeric", month: "short" })}`;
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <SectionHeader title={title} action={<AppText variant="small" muted>{String(count)}</AppText>} />
      <View style={styles.list}>{children}</View>
    </View>
  );
}

export default function WorkScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams<{ add?: string; shift?: string; filter?: string; at?: string }>();
  const data = useUserData();
  const { shifts, shiftsLoaded, shiftsError, refreshShifts, profile, employers, addEmployer } = data;
  const today = londonClock(new Date()).date as string;
  const weekStart = profile?.settings?.weekStart || "Mon";

  const [view, setView] = useState<"list" | "week" | "calendar">("list");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [completedLimit, setCompletedLimit] = useState(COMPLETED_STEP);
  const [weekOffset, setWeekOffset] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
  };

  const [formOpen, setFormOpen] = useState(false);
  const [addDate, setAddDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Requests from Home: open the form or a shift's details. Each request
  // carries a fresh value, so it is acted on once (state set during render,
  // the React pattern for responding to a changed prop).
  const [handled, setHandled] = useState<{ add?: string; shift?: string; at?: string }>({});
  if (params.add && params.add !== handled.add) {
    setHandled((h) => ({ ...h, add: params.add }));
    setEditing(null);
    setSaveError("");
    setAddDate(null);
    setFormOpen(true);
  }
  // "Review unpaid shifts" from Home, Zero or Money: the list, on Unpaid.
  if (params.filter && params.at && params.at !== handled.at) {
    setHandled((h) => ({ ...h, at: params.at }));
    setView("list");
    setFilter(params.filter);
    setQuery("");
    setSearchOpen(false);
  }
  if (params.shift && params.shift !== handled.shift) {
    setHandled((h) => ({ ...h, shift: params.shift }));
    setDetailId(params.shift);
  }

  const sections = useMemo(() => workSections(shifts, today, { filter, query, completedLimit }) as Sections, [shifts, today, filter, query, completedLimit]);
  const week = useMemo(() => weekView(shifts, today, weekStart, weekOffset) as Week, [shifts, today, weekStart, weekOffset]);
  const detail = detailId ? shifts.find((s) => s.id === detailId) ?? null : null;
  const filtering = filter !== "all" || query.trim() !== "";

  const refresh = async () => {
    setRefreshing(true);
    await refreshShifts();
    setRefreshing(false);
  };

  // Every change reports the same way as the web: an error offers a retry,
  // a saved change whose list couldn't reload says so.
  const report = (r: ChangeResult, retry: () => void) => {
    if (r.error) toast.show(r.error, { tone: "danger", action: { label: "Try again", run: retry } });
    else if (r.refreshError) toast.show(REFRESH_ERROR, { tone: "danger", action: { label: "Refresh", run: () => void refreshShifts() } });
  };

  const togglePaid = async (s: Shift, undo = true) => {
    setBusyId(s.id);
    const r = await data.setShiftPaid(s.id, !s.paid);
    setBusyId(null);
    report(r, () => void togglePaid(s, undo));
    if (!r.error && !undo) haptics.tap(); // an undo
    // A wrong tap is easy to make, so every change offers an undo.
    if (!r.error && !r.refreshError && undo) {
      const back = { ...s, paid: !s.paid };
      if (s.paid) haptics.tap();
      else haptics.success();
      toast.show(s.paid ? "Marked as unpaid." : "Marked as paid.", { tone: "success", action: { label: "Undo", run: () => void togglePaid(back, false) } });
    }
  };

  const remove = async (s: Shift) => {
    setBusyId(s.id);
    const r = await data.removeShift(s.id);
    setBusyId(null);
    report(r, () => void remove(s));
    if (!r.error) {
      setDetailId(null);
      haptics.warning();
      toast.show("Shift deleted.");
    }
  };

  const openAdd = (date?: string) => {
    setAddDate(date ?? null);
    setEditing(null);
    setSaveError("");
    setFormOpen(true);
  };
  const openEdit = (s: Shift) => {
    setDetailId(null);
    setEditing(s);
    setSaveError("");
    setFormOpen(true);
  };

  const save = async (form: ShiftFormValues) => {
    setSaving(true);
    setSaveError("");
    const r = editing ? await data.updateShift(editing.id, form) : await data.createShift(form);
    if (r.error) {
      setSaveError(SAVE_ERROR);
      setSaving(false);
      return;
    }
    if (r.refreshError) toast.show(REFRESH_ERROR, { tone: "danger", action: { label: "Refresh", run: () => void refreshShifts() } });
    else {
      haptics.success();
      toast.show(editing ? "Shift updated." : "Shift added.", { tone: "success" });
    }
    // Remember a new employer so it's offered next time (web behaviour).
    const name = String(r.row?.employer ?? form.employer ?? "").trim();
    const rate = Number(r.row?.rate ?? form.rate);
    if (name && rate > 0 && !employers.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
      await addEmployer({ id: newId(), name, rate }); // non fatal: the shift is saved either way
    }
    setSaving(false);
    setFormOpen(false);
    setEditing(null);
  };

  const rowProps = { today, onOpen: (s: Shift) => setDetailId(s.id), onTogglePaid: togglePaid };

  let body: React.ReactNode;
  if (!shiftsLoaded && shiftsError) {
    body = <ErrorState title="Couldn't load your shifts" description="Something went wrong while loading. Your shifts are safe; try again in a moment." retrying={refreshing} onRetry={refresh} />;
  } else if (!shiftsLoaded) {
    body = (
      <View style={styles.list} accessibilityLabel="Loading your shifts" accessibilityState={{ busy: true }}>
        {[0, 1, 2].map((i) => <Skeleton key={i} height={96} />)}
      </View>
    );
  } else if (shifts.length === 0) {
    body = (
      <EmptyState
        icon={<CalendarDays size={26} color={colors.accentText} />}
        title="No shifts yet"
        description="Add your first shift to plan your week and see what you'll earn."
        action={<Button onPress={() => openAdd()} iconLeft={<Plus size={18} color={colors.onAccent} />}>Add shift</Button>}
      />
    );
  } else if (view === "calendar") {
    body = (
      <CalendarView
        shifts={shifts}
        today={today}
        weekStart={weekStart}
        busyId={busyId}
        onOpen={(s) => setDetailId(s.id)}
        onTogglePaid={togglePaid}
        onAdd={(date) => openAdd(date)}
      />
    );
  } else if (view === "week") {
    body = (
      <View style={styles.stack5}>
        <View style={styles.weekNav}>
          <IconButton label="Previous week" onPress={() => setWeekOffset((o) => o - 1)}>
            <ChevronLeft size={20} color={colors.text} />
          </IconButton>
          <View style={styles.weekTitle}>
            <AppText variant="h3" accessibilityLiveRegion="polite">{rangeLabel(week.start, week.end)}</AppText>
            {week.isCurrent ? (
              <AppText variant="small" muted>This week</AppText>
            ) : (
              <Button variant="tertiary" size="sm" onPress={() => setWeekOffset(0)}>Back to this week</Button>
            )}
          </View>
          <IconButton label="Next week" onPress={() => setWeekOffset((o) => o + 1)}>
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
        </View>
        <MetricRow>
          <Metric label={week.totals.count === 1 ? "shift" : "shifts"} value={String(week.totals.count)} />
          <Metric label="hours" value={formatHours(week.totals.hours)} />
          <Metric label="est. gross" value={formatAmount(week.totals.gross)} />
        </MetricRow>
        {week.days.map((d) => (
          <View key={d.date} style={styles.section}>
            <View style={styles.dayHead}>
              <AppText variant="h3">{formatShortDate(d.date)}</AppText>
              {d.isToday ? <StatusChip status="today" /> : null}
            </View>
            {d.shifts.length ? (
              <View style={styles.list}>{d.shifts.map((s) => <ShiftRow key={s.id} shift={s} showDate={false} busy={busyId === s.id} {...rowProps} />)}</View>
            ) : (
              <AppText variant="small" muted>No shifts</AppText>
            )}
          </View>
        ))}
      </View>
    );
  } else {
    body = (
      <View style={styles.stack5}>
        <View style={styles.stack3}>
          <View style={styles.filterRow}>
            <View style={styles.flex}>
              <ChipGroup
                label="Filter shifts"
                value={filter}
                options={FILTERS as { id: string; label: string }[]}
                onChange={(id) => {
                  setFilter(id);
                  setCompletedLimit(COMPLETED_STEP);
                }}
              />
            </View>
            <IconButton label={searchOpen ? "Close search" : "Search shifts"} onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))}>
              {searchOpen ? <X size={20} color={colors.text} /> : <Search size={20} color={colors.text} />}
            </IconButton>
          </View>
          {searchOpen ? (
            <Input
              label="Search shifts"
              placeholder="Search employer, notes or date"
              value={query}
              autoFocus
              onChangeText={(v) => {
                setQuery(v);
                setCompletedLimit(COMPLETED_STEP);
              }}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          ) : null}
          <AppText variant="small" muted accessibilityLiveRegion="polite">
            {`${sections.totals.count} shift${sections.totals.count === 1 ? "" : "s"} · ${formatHours(sections.totals.hours)} · ${formatAmount(sections.totals.gross)} before tax`}
          </AppText>
        </View>
        {sections.total === 0 ? (
          <EmptyState
            title="No shifts match"
            description={filtering ? "Try a different filter or search." : "Nothing to show yet."}
            action={
              filtering ? (
                <Button
                  variant="outline"
                  onPress={() => {
                    setFilter("all");
                    closeSearch();
                  }}
                >
                  Show all shifts
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {sections.today.length ? (
              <Section title="Today" count={sections.today.length}>
                {sections.today.map((s) => <ShiftRow key={s.id} shift={s} busy={busyId === s.id} {...rowProps} />)}
              </Section>
            ) : null}
            {sections.upcoming.length ? (
              <Section title="Upcoming" count={sections.upcoming.length}>
                {sections.upcoming.map((s) => <ShiftRow key={s.id} shift={s} busy={busyId === s.id} {...rowProps} />)}
              </Section>
            ) : null}
            {sections.completed.length ? (
              <Section title="Completed" count={sections.completed.length + sections.hiddenCompleted}>
                {sections.completed.map((s) => <ShiftRow key={s.id} shift={s} busy={busyId === s.id} {...rowProps} />)}
              </Section>
            ) : null}
            {sections.hiddenCompleted > 0 ? (
              <Button variant="outline" block onPress={() => setCompletedLimit((n) => n + COMPLETED_STEP)}>
                {`Show older shifts (${sections.hiddenCompleted})`}
              </Button>
            ) : null}
          </>
        )}
      </View>
    );
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accentText} colors={[colors.accentText]} />}>
      <PageHeader
        title="Work"
        action={<Button onPress={() => openAdd()} iconLeft={<Plus size={18} color={colors.onAccent} />}>Add shift</Button>}
      />
      {shiftsLoaded && shifts.length ? (
        <ChipGroup label="View" value={view} options={VIEWS} onChange={setView} />
      ) : null}
      {body}

      {detail ? (
        <ShiftDetails
          shift={detail}
          today={today}
          busy={busyId === detail.id}
          onClose={() => setDetailId(null)}
          onEdit={openEdit}
          onTogglePaid={togglePaid}
          onDelete={remove}
        />
      ) : null}
      {/* Wait for the shifts, so a new shift is prefilled from the last one. */}
      {formOpen && shiftsLoaded ? (
        <ShiftForm
          editingShift={editing}
          initialDate={addDate}
          shifts={shifts}
          employers={employers}
          today={today}
          saving={saving}
          saveError={saveError}
          onSave={save}
          onClose={() => {
            if (saving) return;
            setFormOpen(false);
            setEditing(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack3: { gap: space[3] },
  stack5: { gap: space[5] },
  section: { gap: space[3] },
  list: { gap: space[3] },
  filterRow: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  flex: { flex: 1 },
  weekNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  weekTitle: { flex: 1, alignItems: "center" },
  dayHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
