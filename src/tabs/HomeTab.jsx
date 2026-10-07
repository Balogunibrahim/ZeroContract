// Home (ZC 040). Answers three questions immediately (UI spec):
//   What am I working next?  How much am I making?  Is there anything I need to know?
// Every value comes from the user's recorded shifts via lib/finance/home.js.
import { useMemo } from "react";
import { Plus, Car, CheckCircle2, MoonStar } from "lucide-react";
import { Page, Stack, Cluster, Grid, Card, Button, Badge, StatusChip, SectionHeader, MoneyDisplay, Metric } from "../components/ui";
import {
  londonClock,
  nextUpcomingShift,
  dayLabel,
  isOvernight,
  weekSummary,
  unpaidSummary,
  homeInsight,
  greetingFor,
} from "../lib/finance/home";
import { formatAmount, formatHours, formatLongDate, formatShortDate } from "../lib/format";
import { HomeLoading, HomeLoadError, HomeRefreshError, HomeFirstShift, HomeNothingPlanned } from "../components/home/HomeStates";
import { PendingSummary } from "../components/work/PendingShifts";

function NextShiftCard({ shift, today, clock, onView }) {
  const overnight = isOvernight(shift);
  const started = (shift.date === clock.date && shift.start && clock.minutes >= Number(shift.start.slice(0, 2)) * 60 + Number(shift.start.slice(3, 5))) || shift.date < clock.date;
  return (
    <Card variant="hero" as="section" aria-labelledby="home-next-title">
      <Stack gap={4}>
        <Cluster justify="space-between">
          <p className="zc-eyebrow" id="home-next-title">Next shift</p>
          {started && <Badge tone="gold">In progress</Badge>}
        </Cluster>
        <Stack gap={1}>
          <p className="zc-h3" style={{ margin: 0 }}>
            {dayLabel(shift.date, today)}
            <span className="zc-text-muted" style={{ fontWeight: 500 }}> · {formatShortDate(shift.date)}</span>
          </p>
          {shift.start && shift.end ? (
            <p className="zc-display zc-num" style={{ margin: 0 }}>
              {shift.start}–{shift.end}
            </p>
          ) : (
            <p className="zc-h2" style={{ margin: 0 }}>Times not set</p>
          )}
          <Cluster gap={2}>
            <span style={{ fontWeight: 600 }}>{shift.employer || "No employer set"}</span>
            {overnight && (
              <span className="zc-text-muted" style={{ display: "inline-flex", alignItems: "center", gap: "var(--zc-space-1)", fontSize: "var(--zc-text-small)" }}>
                <MoonStar size={14} aria-hidden="true" /> Ends next day
              </span>
            )}
          </Cluster>
        </Stack>
        <Cluster justify="space-between" align="flex-end" gap={4}>
          <Stack gap={1}>
            <p className="zc-eyebrow">Expected pay</p>
            <MoneyDisplay amount={shift.earnings} size="lg" />
            <span className="zc-text-muted" style={{ fontSize: "var(--zc-text-small)" }}>
              Before tax · {formatHours(shift.hours)}
            </span>
          </Stack>
          {shift.travelCost > 0 && (
            <span className="zc-text-muted zc-num" style={{ display: "inline-flex", alignItems: "center", gap: "var(--zc-space-1)", fontSize: "var(--zc-text-small)" }}>
              <Car size={16} aria-hidden="true" /> {formatAmount(shift.travelCost)} travel
            </span>
          )}
        </Cluster>
        <Button variant="outline" className="zc-btn--on-hero" onClick={() => onView(shift)}>View shift</Button>
      </Stack>
    </Card>
  );
}

function ThisWeek({ week }) {
  return (
    <section aria-labelledby="home-week-title">
      <SectionHeader eyebrow="This week" title="What you've earned" id="home-week-title" />
      <Card>
        <Stack gap={4}>
          <Grid cols={3} gap={3}>
            <Metric label="Earned" value={formatAmount(week.earned)} />
            <Metric label="Hours worked" value={formatHours(week.hours)} />
            <Metric label="Real hourly rate" value={week.realRate === null ? "—" : `${formatAmount(week.realRate)}`} hint={week.realRate === null ? undefined : "after travel"} />
          </Grid>
          <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)" }}>
            {formatShortDate(week.start)} to {formatShortDate(week.end)} · before tax
            {week.scheduledCount > 0 && <> · {formatAmount(week.scheduledEarnings)} more scheduled</>}
          </p>
        </Stack>
      </Card>
    </section>
  );
}

function MoneyToChase({ unpaid, onReview }) {
  return (
    <section aria-labelledby="home-chase-title">
      <SectionHeader eyebrow="Money to chase" title={unpaid.count ? "Still marked unpaid" : "All caught up"} id="home-chase-title" />
      <Card>
        {unpaid.count ? (
          <Stack gap={4}>
            <Cluster justify="space-between" align="flex-end">
              <Stack gap={1}>
                <MoneyDisplay amount={unpaid.amount} size="lg" />
                <span className="zc-text-muted" style={{ fontSize: "var(--zc-text-small)" }}>
                  from {unpaid.count} completed shift{unpaid.count === 1 ? "" : "s"}
                </span>
              </Stack>
              <StatusChip status="unpaid" />
            </Cluster>
            <Button variant="outline" onClick={onReview}>Review unpaid shifts</Button>
          </Stack>
        ) : (
          <Cluster gap={3} align="flex-start" style={{ flexWrap: "nowrap" }}>
            <CheckCircle2 size={22} aria-hidden="true" style={{ color: "var(--zc-color-success)", flex: "0 0 auto" }} />
            <p style={{ margin: 0 }}>Every completed shift is marked as paid.</p>
          </Cluster>
        )}
      </Card>
    </section>
  );
}

function ZeroSays({ insight, onAction }) {
  return (
    <section aria-labelledby="home-zero-title">
      <Card variant="tint">
        <Stack gap={3}>
          <Cluster gap={2}>
            <span
              aria-hidden="true"
              style={{ width: 28, height: 28, borderRadius: "var(--zc-radius-sm)", display: "grid", placeItems: "center", background: "var(--zc-color-hero)", color: "var(--zc-color-gold)", fontFamily: "var(--zc-font-display)", fontWeight: 700 }}
            >
              Z
            </span>
            <h2 className="zc-eyebrow" id="home-zero-title">Zero says</h2>
          </Cluster>
          <p style={{ margin: 0, fontSize: "var(--zc-text-body-lg)", lineHeight: "var(--zc-leading-snug)", fontWeight: 500 }}>{insight.text}</p>
          <div>
            <Button variant="tertiary" onClick={() => onAction(insight.action.target)} style={{ marginLeft: "calc(-1 * var(--zc-space-3))" }}>
              {insight.action.label}
            </Button>
          </div>
        </Stack>
      </Card>
    </section>
  );
}

/**
 * @param {object} props
 * @param {string} props.firstName
 * @param {Array} props.shifts       enriched shifts (lib/finance/shifts enrichShifts)
 * @param {"Mon"|"Sun"} props.weekStart
 * @param {Function} props.onAddShift
 * @param {Function} props.onViewShift  (shift) => void
 * @param {Function} props.onNavigate   (target: "work"|"money"|"travel"|"zero"|"addShift") => void
 * @param {"loading"|"error"|"ready"} [props.status]  first load state (ZC 041)
 * @param {boolean} [props.refreshError]  a later refresh failed; figures may be out of date
 * @param {boolean} [props.retrying]      a retry is running
 * @param {Function} [props.onRetry]      try loading again
 * @param {boolean} [props.offline]
 * @param {object} [props.pending]       shifts saved offline, waiting to upload (ZC 121)
 * @param {Date} [props.now]           for tests
 */
export default function HomeTab({ firstName, shifts, weekStart = "Mon", onAddShift, onViewShift, onNavigate, status = "ready", refreshError = false, retrying = false, onRetry, offline = false, pending = null, now }) {
  const clock = londonClock(now || new Date());
  const today = clock.date;
  const data = useMemo(() => {
    const next = nextUpcomingShift(shifts, clock);
    const week = weekSummary(shifts, today, weekStart);
    const unpaid = unpaidSummary(shifts, today);
    return { next, week, unpaid, insight: homeInsight({ enriched: shifts, today, next, week, unpaid }) };
    // Justified disable: `clock` is a new object every render, so listing it
    // would recompute on every render. Its only inputs that matter are the
    // date (today) and the minute (has today's shift finished yet?), which
    // are listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shifts, today, weekStart, clock.minutes]);

  const go = (target) => (target === "addShift" ? onAddShift() : onNavigate(target));

  return (
    <Page size="narrow">
      <header style={{ marginBottom: "var(--zc-space-6)" }}>
        <p className="zc-eyebrow">{formatLongDate(today)}</p>
        <h1 className="zc-h1" style={{ marginTop: "var(--zc-space-1)" }}>
          {greetingFor(clock.minutes)}{firstName ? `, ${firstName}` : ""}
        </h1>
      </header>
      {status === "loading" ? (
        <HomeLoading onAddShift={onAddShift} />
      ) : status === "error" ? (
        <Stack gap={6}>
          <PendingSummary pending={pending} offline={offline} onOpen={() => onNavigate("work")} />
          <HomeLoadError offline={offline} retrying={retrying} onRetry={onRetry} onAddShift={onAddShift} />
        </Stack>
      ) : (
        <Stack gap={6}>
          {refreshError && !offline && <HomeRefreshError retrying={retrying} onRetry={onRetry} />}
          <PendingSummary pending={pending} offline={offline} onOpen={() => onNavigate("work")} />
          {shifts.length === 0 && !pending?.items?.length ? (
            <HomeFirstShift onAddShift={onAddShift} />
          ) : (
            <>
              {data.next ? (
                <>
                  <NextShiftCard shift={data.next} today={today} clock={clock} onView={onViewShift} />
                  <Button block size="lg" raised iconLeft={<Plus size={20} aria-hidden="true" />} onClick={onAddShift}>
                    Add shift
                  </Button>
                </>
              ) : (
                <HomeNothingPlanned onAddShift={onAddShift} onSeePast={() => onNavigate("work")} />
              )}
              <ThisWeek week={data.week} />
              <MoneyToChase unpaid={data.unpaid} onReview={() => onNavigate("work")} />
              {data.insight.id !== "no-shifts" && <ZeroSays insight={data.insight} onAction={go} />}
            </>
          )}
        </Stack>
      )}
    </Page>
  );
}
