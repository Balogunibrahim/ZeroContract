// Money (ZC 070). Answers: how much have I earned, how much am I expecting,
// how much am I still owed, what will I take home, what is my real hourly
// rate. Actual figures (from recorded shifts) are shown to the penny;
// estimates (tax, take home) are labelled and rounded to the pound.
// Every figure comes from the existing finance engine: lib/finance/money.js
// only chooses the shifts for the period; the tax year estimate is the
// unchanged taxEstimateForShifts result passed in by App.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Scale, ReceiptText, Car, CheckCircle2, ArrowRight, Plus, Wallet } from "lucide-react";
import ShiftComparison from "../components/ShiftComparison";
import PayslipChecker from "../components/PayslipChecker";
import {
  Page, Stack, Cluster, Grid, Card, Button, IconButton, Select, DateInput, MoneyDisplay, Metric,
  SectionHeader, StatusChip, Badge, Chip, EmptyState,
} from "../components/ui";
import { todayISO, taxYearFor } from "../lib/finance/dates";
import { PERIODS, resolvePeriod, shiftsInPeriod, moneySummary, allPaydays, defaultPayday, weekRangeAt, monthRange } from "../lib/finance/money";
import { earningsBreakdown, takeHomeSplit } from "../lib/finance/breakdown";
import { shiftStatus } from "../lib/finance/work";
import { formatAmount, formatHours, formatShortDate, formatDateRange, formatMonthYear, formatWholeAmount } from "../lib/format";

const REGION_LABEL = { rest_of_uk: "England, Wales and NI", scotland: "Scotland" };
const OWED_PREVIEW = 4;

/** "2026/27 tax year" — the take home estimate always carries this label. */
function taxYearLabel(taxYear) {
  return `${taxYear.key.replace("-", "/")} tax year`;
}

/** "6 Apr 2026 to 5 Apr 2027" */
function taxYearDates(taxYear) {
  const f = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${f(taxYear.start)} to ${f(taxYear.end)}`;
}

function Facts({ rows }) {
  return (
    <dl className="zc-facts">
      {rows.map(([label, value, note, kind]) => (
        <div className={kind ? `zc-facts__row zc-facts__row--${kind}` : "zc-facts__row"} key={label}>
          <dt>{label}</dt>
          <dd className="zc-num">
            {value}
            {note && <span className="zc-facts__note">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ToolRow({ icon, title, text, badge, onClick }) {
  return (
    <button type="button" className="zc-tool-row" onClick={onClick}>
      <span className="zc-tool-row__icon" aria-hidden="true">{icon}</span>
      <span className="zc-tool-row__text">
        <span className="zc-tool-row__title">{title}{badge}</span>
        <span className="zc-tool-row__desc">{text}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="zc-tool-row__chevron" />
    </button>
  );
}

/** The period filter and its navigation. */
function PeriodControls({ kind, setKind, label, isCurrent, onPrev, onNext, onReset, resetLabel, paydays, payday, setPayday, today, custom, setCustom, customError }) {
  return (
    <Stack gap={3}>
      <div className="zc-chip-row" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <Chip key={p.id} pressed={kind === p.id} onClick={() => setKind(p.id)}>{p.label}</Chip>
        ))}
      </div>
      {(kind === "week" || kind === "month") && (
        <Cluster justify="space-between" gap={2} style={{ flexWrap: "nowrap" }}>
          <IconButton label={kind === "week" ? "Previous week" : "Previous month"} onClick={onPrev}>
            <ChevronLeft size={20} aria-hidden="true" />
          </IconButton>
          <div style={{ textAlign: "center", minWidth: 0 }}>
            <p className="zc-h3 zc-num" style={{ margin: 0 }} aria-live="polite">{label}</p>
            {isCurrent ? (
              <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)" }}>{kind === "week" ? "This week" : "This month"}</p>
            ) : (
              <Button variant="tertiary" size="sm" onClick={onReset}>{resetLabel}</Button>
            )}
          </div>
          <IconButton label={kind === "week" ? "Next week" : "Next month"} onClick={onNext}>
            <ChevronRight size={20} aria-hidden="true" />
          </IconButton>
        </Cluster>
      )}
      {kind === "pay" && (
        paydays.length ? (
          <Select label="Payday" value={payday || ""} onChange={(e) => setPayday(e.target.value)} hint="Shifts you recorded as paid on this date">
            {paydays.map((d) => (
              <option key={d} value={d}>
                {formatShortDate(d)}{d === today ? " (today)" : d > today ? " (coming up)" : ""}
              </option>
            ))}
          </Select>
        ) : (
          <p className="zc-field__hint" style={{ fontSize: "var(--zc-text-small)" }}>
            No paydays recorded yet. Add a payday when you add or edit a shift to see pay periods here.
          </p>
        )
      )}
      {kind === "custom" && (
        <div className="zc-time-row">
          <DateInput label="From" value={custom.start || ""} max={custom.end || undefined} onChange={(e) => setCustom((c) => ({ ...c, start: e.target.value }))} />
          <DateInput label="To" value={custom.end || ""} min={custom.start || undefined} onChange={(e) => setCustom((c) => ({ ...c, end: e.target.value }))} error={customError} />
        </div>
      )}
    </Stack>
  );
}

// Tax year take home (ZC 070). This is the existing tax year estimate,
// unchanged, and is labelled with its tax year everywhere so it can never be
// read as belonging to the week, month or pay period selected above.
// Period take home is ZC 071.
function TakeHome({ taxEstimate, region, today }) {
  const [showMaths, setShowMaths] = useState(false);
  if (!taxEstimate) {
    const year = taxYearLabel(taxYearFor(today));
    return (
      <Card as="section" aria-labelledby="money-takehome">
        <Stack gap={2}>
          <p className="zc-eyebrow">Estimate · {year}</p>
          <h2 className="zc-h3" id="money-takehome">Estimated take home <span className="zc-takehome__scope">{year}</span></h2>
          <p className="zc-text-muted" style={{ margin: 0 }}>Set your tax region in Profile to see an estimate of tax and take home for the {year}.</p>
        </Stack>
      </Card>
    );
  }
  const takeHome = taxEstimate.estimatedTakeHome || 0;
  // Split, pence kept and effective rate come from the engine (ZC 071).
  const split = takeHomeSplit(taxEstimate);
  const gross = split.gross;
  const LABELS = { home: "Take home (tax year)", tax: "Income Tax", ni: "National Insurance", loan: "Student loan", pension: "Pension" };
  const parts = split.parts.map((p) => ({ ...p, label: LABELS[p.key] }));
  const keepPence = split.keepPence;
  const effPct = split.effectivePct.toFixed(1);
  const year = taxYearLabel(taxEstimate.taxYear);

  return (
    <Card as="section" variant="hero" aria-labelledby="money-takehome" className="zc-takehome">
      <Stack gap={4}>
        <Cluster justify="space-between" align="flex-start" gap={2}>
          <Stack gap={1}>
            <p className="zc-eyebrow">Whole tax year · {taxYearDates(taxEstimate.taxYear)}</p>
            <h2 className="zc-h3" id="money-takehome" style={{ margin: 0 }}>
              Estimated take home <span className="zc-takehome__scope">{year}</span>
            </h2>
          </Stack>
          <Badge tone="gold">Estimate</Badge>
        </Cluster>
        <div>
          <Cluster gap={2} align="baseline">
            <MoneyDisplay amount={takeHome} size="xl" wholePounds />
            <span className="zc-takehome__per">for the {year}</span>
          </Cluster>
          <p className="zc-text-muted" style={{ margin: "var(--zc-space-1) 0 0", fontSize: "var(--zc-text-small)" }}>
            From {formatWholeAmount(gross)} gross across {taxEstimate.shiftCount} shift{taxEstimate.shiftCount === 1 ? "" : "s"} in the {year}, worked and scheduled. Not the period selected above.
            {keepPence !== null && <> You keep about {keepPence}p of every £1.</>}
          </p>
        </div>
        <div className="zc-split" role="img" aria-label={`${year}: ${parts.map((p) => `${p.label} about ${formatWholeAmount(p.value)}`).join(", ")}`}>
          {parts.map((p) => (
            <span key={p.key} className={`zc-split__seg zc-split__seg--${p.key}`} style={{ width: `${p.pct}%` }} />
          ))}
        </div>
        <ul className="zc-split-legend">
          {parts.map((p) => (
            <li key={p.key}>
              <span className={`zc-split__dot zc-split__seg--${p.key}`} aria-hidden="true" />
              <span>{p.label}</span>
              <span className="zc-num">{formatWholeAmount(p.value)}</span>
            </li>
          ))}
        </ul>
        <div>
          <Button variant="outline" className="zc-btn--on-hero" size="sm" aria-expanded={showMaths} onClick={() => setShowMaths((v) => !v)}>
            {showMaths ? "Hide the maths" : "See the maths"}
          </Button>
          {showMaths && (
            <div className="zc-takehome__maths">
              <Facts
                rows={[
                  [`Gross earnings, ${year}`, formatAmount(gross)],
                  ["Income Tax", `−${formatAmount(taxEstimate.estimatedIncomeTax || 0)}`],
                  ["National Insurance", `−${formatAmount(taxEstimate.estimatedNI || 0)}`],
                  ...(taxEstimate.estimatedStudentLoan > 0 ? [["Student loan", `−${formatAmount(taxEstimate.estimatedStudentLoan)}`]] : []),
                  ...(taxEstimate.estimatedPension > 0 ? [["Pension", `−${formatAmount(taxEstimate.estimatedPension)}`]] : []),
                  [`Estimated take home, ${year}`, formatAmount(takeHome)],
                ]}
              />
            </div>
          )}
        </div>
        <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-micro)" }}>
          Effective rate {effPct}% for the {year}{region ? ` · ${region}` : ""}. This covers the whole tax year, not the week, month or pay period selected above. A rough estimate, not financial advice.
        </p>
      </Stack>
    </Card>
  );
}

export default function MoneyTab({ profile, taxEstimate, baselineEarnings, shifts = [], employers, onUpgrade, travelTotal = 0, travelShiftCount = 0, onOpenTravel, onReviewUnpaid, onMarkShiftsPaid, onPayslipChecked, onAddShift, initialPeriod = "month" }) {
  const today = todayISO();
  const weekStart = profile?.settings?.weekStart || "Mon";
  const isPlus = !!profile?.settings?.zeroPlus;
  const [showCompare, setShowCompare] = useState(false);
  const [showPayslip, setShowPayslip] = useState(false);

  const [kind, setKind] = useState(initialPeriod);
  const [offset, setOffset] = useState(0);
  const paydays = useMemo(() => allPaydays(shifts), [shifts]);
  const [payday, setPayday] = useState(() => defaultPayday(shifts, today));
  const [custom, setCustom] = useState(() => ({ ...monthRange(today) }));

  const changeKind = (k) => { setKind(k); setOffset(0); };
  const period = useMemo(() => resolvePeriod({ kind, today, weekStart, offset, payday, custom }), [kind, today, weekStart, offset, payday, custom]);
  const selected = useMemo(() => shiftsInPeriod(shifts, period), [shifts, period]);
  const m = useMemo(() => moneySummary(selected, today), [selected, today]);
  const b = useMemo(() => earningsBreakdown({ allShifts: shifts, selected, profile }), [shifts, selected, profile]);
  const customError = kind === "custom" && custom.start && custom.end && custom.end < custom.start ? "The end date must be on or after the start date." : undefined;

  const range = kind === "week" ? weekRangeAt(today, weekStart, offset) : kind === "month" ? monthRange(today, offset) : null;
  const navLabel = kind === "week" ? formatDateRange(range.start, range.end) : kind === "month" ? formatMonthYear(range.start) : "";
  const context =
    kind === "pay" ? (payday ? `Paid on ${formatShortDate(payday)}` : "No pay period")
      : kind === "custom" ? (period ? formatDateRange(period.start, period.end) : "Choose dates")
        : navLabel;

  const owed = [...m.unpaidShifts].sort((a, b) => (a.date < b.date ? -1 : 1));

  const tools = (
    <section aria-labelledby="money-tools">
      <SectionHeader id="money-tools" title="Check your pay" />
      <Stack gap={2}>
        <ToolRow icon={<Scale size={22} strokeWidth={2} />} title="Compare shifts" text="See if a new offer really pays more after travel" onClick={() => setShowCompare(true)} />
        <ToolRow
          icon={<ReceiptText size={22} strokeWidth={2} />}
          title="Check a payslip"
          badge={<Badge tone="gold" style={{ marginLeft: "var(--zc-space-2)" }}>Zero+</Badge>}
          text="Catch underpayment against the shifts you logged"
          onClick={() => (isPlus ? setShowPayslip(true) : onUpgrade && onUpgrade())}
        />
      </Stack>
    </section>
  );
  const dialogs = (
    <>
      {showCompare && <ShiftComparison profile={profile} baselineEarnings={baselineEarnings} onClose={() => setShowCompare(false)} />}
      {showPayslip && <PayslipChecker shifts={shifts || []} employers={employers || []} profile={profile} onMarkPaid={onMarkShiftsPaid} onChecked={onPayslipChecked} onClose={() => setShowPayslip(false)} />}
    </>
  );

  // ZC 130: first time, nothing to total yet. Say what Money will show and
  // how to start, instead of a page of zeros. Compare shifts works without data.
  if (shifts.length === 0) {
    return (
      <Page size="narrow">
        <header className="zc-section-header" style={{ marginBottom: "var(--zc-space-5)" }}>
          <div className="zc-section-header__text">
            <p className="zc-eyebrow">Earnings and pay</p>
            <h1 className="zc-h1">Money</h1>
          </div>
        </header>
        <Stack gap={8}>
          <Card as="section" aria-label="No earnings yet">
            <EmptyState
              icon={<Wallet size={26} />}
              title="Your money starts with your first shift"
              description="Log a shift and Money shows what you've earned, what's still owed, and your estimated take home after tax and travel."
              action={onAddShift && <Button onClick={onAddShift} iconLeft={<Plus size={18} aria-hidden="true" />}>Add a shift</Button>}
            />
          </Card>
          {tools}
        </Stack>
        {dialogs}
      </Page>
    );
  }

  return (
    <Page size="wide">
      <header className="zc-section-header" style={{ marginBottom: "var(--zc-space-5)" }}>
        <div className="zc-section-header__text">
          <p className="zc-eyebrow">Earnings and pay</p>
          <h1 className="zc-h1">Money</h1>
        </div>
      </header>

      <div className="zc-money-screen">
        <div className="zc-money-screen__controls">
          <PeriodControls
            kind={kind} setKind={changeKind} label={navLabel} isCurrent={offset === 0}
            onPrev={() => setOffset((o) => o - 1)} onNext={() => setOffset((o) => o + 1)} onReset={() => setOffset(0)}
            resetLabel={kind === "week" ? "Back to this week" : "Back to this month"}
            paydays={paydays} payday={payday} setPayday={setPayday} today={today}
            custom={custom} setCustom={setCustom} customError={customError}
          />
        </div>

        <div className="zc-money-screen__main">
          {/* 1. Primary figure */}
          <section aria-labelledby="money-earned" className="zc-money-screen__primary">
            <p className="zc-eyebrow" id="money-earned">Earned · {context}</p>
            <MoneyDisplay amount={m.earned} size="xl" />
            <p className="zc-text-muted" style={{ margin: "var(--zc-space-1) 0 0" }}>
              {m.workedCount
                ? `From ${m.workedCount} shift${m.workedCount === 1 ? "" : "s"} worked · ${formatHours(m.hoursWorked)} · before tax`
                : period ? "No shifts worked in this period yet" : "Choose a period to see your money"}
            </p>
            {m.expected > 0 && (
              <p className="zc-money-screen__expected zc-num">
                + {formatAmount(m.expected)} expected from {m.scheduledCount} scheduled shift{m.scheduledCount === 1 ? "" : "s"}
              </p>
            )}
          </section>

          {/* 2. Key metrics */}
          <Grid cols={3} gap={3} className="zc-money-screen__metrics">
            <Metric label="Expected" value={formatAmount(m.expected)} hint="scheduled, before tax" />
            <Metric label="Unpaid" value={formatAmount(m.unpaid)} hint={m.unpaidCount ? `${m.unpaidCount} shift${m.unpaidCount === 1 ? "" : "s"} owed` : "nothing owed"} />
            <Metric label="Paid" value={formatAmount(m.paid)} hint={`${m.paidCount} shift${m.paidCount === 1 ? "" : "s"} marked paid`} />
          </Grid>

          {/* 3. Earnings breakdown (ZC 071): every figure from lib/finance/breakdown.js */}
          <section aria-labelledby="money-breakdown">
            <SectionHeader
              id="money-breakdown"
              title="Earnings breakdown"
              description={period ? `${context} · worked and scheduled shifts` : "Choose a period"}
              action={b.tax && <Badge tone="outline">Includes estimates</Badge>}
            />
            <Facts
              rows={[
                ["Gross pay", formatAmount(b.gross), `${b.shiftCount} shift${b.shiftCount === 1 ? "" : "s"}, before tax`],
                ...(b.tax
                  ? [
                      ["Income Tax", `−${formatWholeAmount(b.tax.incomeTax)}`, "estimate", "est"],
                      ["National Insurance", `−${formatWholeAmount(b.tax.ni)}`, "estimate", "est"],
                      ...(b.tax.studentLoan > 0 ? [["Student loan", `−${formatWholeAmount(b.tax.studentLoan)}`, "estimate", "est"]] : []),
                      ...(b.tax.pension > 0 ? [["Pension", `−${formatWholeAmount(b.tax.pension)}`, "estimate", "est"]] : []),
                      ["Estimated take home", formatWholeAmount(b.tax.takeHome), "this period, estimate", "total"],
                    ]
                  : []),
                ["Travel", b.travel > 0 ? `−${formatAmount(b.travel)}` : formatAmount(0), b.travel > 0 ? "getting there and back" : "no travel recorded"],
                ...(b.tax ? [["Left after tax and travel", formatWholeAmount(b.afterTravel), "estimate", "total"]] : []),
                ["Hours", formatHours(b.hours)],
                ["Real hourly rate", b.realRate === null ? "Not available" : `${formatAmount(b.realRate)}/h`, b.realRate === null ? null : "after travel, before tax"],
                ...(b.tax ? [["Effective hourly rate", b.effectiveRate === null ? "Not available" : `${formatAmount(b.effectiveRate)}/h`, b.effectiveRate === null ? null : "after tax and travel, estimate", "est"]] : []),
              ]}
            />
            <p className="zc-text-muted" style={{ margin: "var(--zc-space-3) 0 0", fontSize: "var(--zc-text-micro)" }}>
              {b.tax
                ? <>Tax is worked out over a whole tax year, so a period's tax and take home are its share of your {b.tax.taxYears.map((k) => k.replace("-", "/")).join(" and ")} tax year estimate, in proportion to what you earn in it. A rough estimate, not financial advice.</>
                : <>Set your tax region in Profile to estimate tax and take home for this period.</>}
            </p>
          </section>

          {/* 4. Money still owed */}
          <section aria-labelledby="money-owed">
            <SectionHeader id="money-owed" title="Still owed" action={m.unpaidCount > 0 && <span className="zc-num zc-money-screen__owed-total">{formatAmount(m.unpaid)}</span>} />
            {m.unpaidCount === 0 ? (
              <Cluster gap={3} align="flex-start" style={{ flexWrap: "nowrap" }}>
                <CheckCircle2 size={22} aria-hidden="true" style={{ color: "var(--zc-color-success)", flex: "0 0 auto" }} />
                <p style={{ margin: 0 }}>{m.workedCount ? "Every shift worked in this period is marked as paid." : "Nothing owed in this period."}</p>
              </Cluster>
            ) : (
              <Stack gap={3}>
                <ul className="zc-owed">
                  {owed.slice(0, OWED_PREVIEW).map((s) => (
                    <li key={s.id} className="zc-owed__row">
                      <span className="zc-owed__text">
                        <span className="zc-owed__title">{formatShortDate(s.date)} · {s.employer || "No employer"}</span>
                        <StatusChip status={shiftStatus(s, today)} />
                      </span>
                      <span className="zc-num zc-owed__amount">{formatAmount(s.earnings)}</span>
                    </li>
                  ))}
                </ul>
                {onReviewUnpaid && (
                  <Button variant="outline" iconRight={<ArrowRight size={18} aria-hidden="true" />} onClick={onReviewUnpaid}>
                    {owed.length > OWED_PREVIEW ? `Review all ${owed.length} in Work` : "Review in Work"}
                  </Button>
                )}
              </Stack>
            )}
          </section>
        </div>

        <aside className="zc-money-screen__side" aria-label="Tax year take home, travel and tools">
          {/* 5. Take home estimate: whole tax year, never the selected period */}
          <TakeHome taxEstimate={taxEstimate} region={REGION_LABEL[profile?.tax_region]} today={today} />

          {/* 6. Travel impact */}
          <section aria-labelledby="money-travel">
            <SectionHeader id="money-travel" title="Travel" />
            <p style={{ margin: "0 0 var(--zc-space-3)" }} className="zc-num">
              {m.travelWorked > 0 && m.travelSharePct !== null
                ? <>Getting to work cost {formatAmount(m.travelWorked)} on shifts worked in this period, about {m.travelSharePct}% of what you earned.</>
                : "No travel costs on shifts worked in this period."}
            </p>
            {onOpenTravel && (
              <ToolRow
                icon={<Car size={22} strokeWidth={2} />}
                title="Travel costs"
                text={travelShiftCount > 0 ? `${formatAmount(travelTotal)} across ${travelShiftCount} shift${travelShiftCount === 1 ? "" : "s"} with travel, all time` : "See what getting to work costs you"}
                onClick={onOpenTravel}
              />
            )}
          </section>

          {/* Tools kept from the previous Money screen */}
          {tools}
        </aside>
      </div>

      {dialogs}
    </Page>
  );
}
