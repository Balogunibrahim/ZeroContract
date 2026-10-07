// Payslip checker (ZC 080): upload, parse, review, compare.
//   start   → upload a PDF or enter the figures by hand
//   reading → the PDF is read on the server (Zero+ checked there); never stored
//   review  → every extracted value is shown and editable before comparing
//   result  → recorded shifts vs the payslip, using the payslip engine
// Comparison maths: lib/finance/payslip.js (unchanged). Upload checks and
// messages: lib/payslipUpload.js.
import { useState, useMemo, useRef } from "react";
import { Upload, PencilLine, Copy, Check, AlertTriangle, ShieldCheck, RotateCcw } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { readFunctionError } from "../lib/functionErrors";
import { shiftsForPeriod, paydaysFor, defaultPayPeriod, describePeriod } from "../lib/finance/payslip";
import { checkPayslip } from "../lib/finance/discrepancy";
import { payrollMessage } from "../lib/payslipMessage";
import { todayISO } from "../lib/finance/dates";
import {
  validatePayslipFile, uploadErrorMessage, canRetry, blankReview, reviewFromFields, filledCount,
  matchEmployer, reviewErrors, fileToBase64, withTimeout,
} from "../lib/payslipUpload";
import { Sheet, Button, Select, DateInput, MoneyInput, Input, Stack, Cluster, Spinner, StatusChip, Badge } from "./ui";
import { formatAmount, formatHours, formatShortDate } from "../lib/format";

function Disclosure({ title, summary, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="zc-disclosure">
      <button type="button" className="zc-disclosure__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>
          <span className="zc-disclosure__title">{title}</span>
          {summary && <span className="zc-disclosure__summary">{summary}</span>}
        </span>
      </button>
      {open && <div className="zc-disclosure__body">{children}</div>}
    </div>
  );
}

export default function PayslipChecker({ shifts, employers, profile, onClose, onMarkPaid, onChecked, initialStep = "start", initialReview = null }) {
  const names = (employers || []).map((e) => e.name);
  const [step, setStep] = useState(initialStep);
  const [error, setError] = useState(null); // { message, retry }
  const [fromUpload, setFromUpload] = useState(0); // how many values were read
  const [review, setReview] = useState(() => ({ ...blankReview(), ...(initialReview || {}) }));
  const [reviewErr, setReviewErr] = useState({});
  const [employer, setEmployer] = useState(names[0] || "");
  const [period, setPeriod] = useState(() => defaultPayPeriod(shifts, names[0] || "", todayISO()));
  const [copied, setCopied] = useState(false);
  const fileRef = useRef(null);
  const lastFile = useRef(null); // kept in memory only, for Try again
  const request = useRef(0);

  const paydays = useMemo(() => paydaysFor(shifts, employer), [shifts, employer]);
  const changeEmployer = (name) => {
    setEmployer(name);
    setPeriod(defaultPayPeriod(shifts, name, todayISO()));
  };
  const setField = (k, v) => {
    setReview((r) => ({ ...r, [k]: v }));
    setReviewErr((e) => ({ ...e, [k]: undefined }));
  };

  const fail = (code) => {
    setError({ message: uploadErrorMessage(code), retry: canRetry(code) && !!lastFile.current });
    setStep("start");
  };

  const upload = async (file) => {
    if (fileRef.current) fileRef.current.value = "";
    setError(null);
    const invalid = validatePayslipFile(file);
    if (invalid) { setError({ message: invalid, retry: false }); return; }
    lastFile.current = file;
    if (typeof navigator !== "undefined" && navigator.onLine === false) { fail("offline"); return; }
    const id = ++request.current;
    setStep("reading");
    try {
      const pdf = await fileToBase64(file);
      const { data, error: fnError } = await withTimeout(supabase.functions.invoke("parse-payslip", { body: { pdf } }));
      if (id !== request.current) return; // cancelled or closed
      let code = null;
      if (fnError) {
        const { status, body } = await readFunctionError(fnError);
        code = body?.error || (status ? "server_error" : navigator.onLine === false ? "offline" : "server_error");
      } else if (data?.error) {
        code = data.error;
      }
      if (code) { fail(code); return; }
      const next = reviewFromFields(data?.fields);
      setReview(next);
      setReviewErr({});
      const match = matchEmployer(names, next.employer);
      if (match) changeEmployer(match);
      setFromUpload(filledCount(next));
      setStep("review");
    } catch (e) {
      if (id !== request.current) return;
      fail(e?.code || (typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "server_error"));
    }
  };

  const cancelReading = () => {
    request.current += 1;
    setStep("start");
  };

  const startManual = () => {
    setError(null);
    setFromUpload(0);
    setReview(blankReview());
    setReviewErr({});
    setStep("review");
  };



  const periodLabel = describePeriod(period);
  const matched = useMemo(() => shiftsForPeriod(shifts, { employer, period }), [shifts, employer, period]);
  // ZC 081: one deterministic check drives the review summary and the result.
  const check = checkPayslip({ matched, payslip: review, period, allShifts: shifts, profile });
  const result = { expectedHours: check.recorded.hours, expectedGross: check.recorded.gross, paid: check.checks.gross.payslip || 0 };

  const compare = () => {
    const errs = reviewErrors(review);
    setReviewErr(errs);
    if (Object.keys(errs).length === 0) {
      setStep("result");
      // Shared with Zero for this session only (ZC 091); never stored.
      onChecked?.({ check, periodLabel, checkedOn: todayISO() });
    }
  };
  const message = payrollMessage({ check, periodLabel, name: profile?.first_name || "" });
  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard unavailable */ }
  };
  const [marking, setMarking] = useState(false);
  const [marked, setMarked] = useState(false);
  const markPaid = async () => {
    if (!onMarkPaid) return;
    setMarking(true);
    const ok = await onMarkPaid(matched.filter((s) => !s.paid).map((s) => s.id));
    setMarking(false);
    if (ok !== false) setMarked(true);
  };

  const noEmployers = names.length === 0;
  const title = step === "review" ? "Check the figures" : step === "result" ? "Payslip check" : "Check a payslip";

  let footer = null;
  if (step === "review") {
    footer = (
      <>
        <Button block size="lg" raised onClick={compare}>Compare with my shifts</Button>
        <Button block variant="tertiary" onClick={() => setStep("start")}>Back</Button>
      </>
    );
  } else if (step === "result") {
    footer = (
      <>
        <Button block size="lg" onClick={onClose}>Done</Button>
        <Button block variant="tertiary" onClick={() => setStep("review")}>Edit the figures</Button>
      </>
    );
  }

  return (
    <Sheet open onClose={onClose} title={title} footer={footer} className="zc-dialog--form">
      {noEmployers ? (
        <p style={{ margin: 0 }}>Add an employer to your shifts first, then you can check a payslip against them.</p>
      ) : step === "start" ? (
        <Stack gap={4}>
          <p className="zc-text-muted" style={{ margin: 0 }}>Upload your payslip PDF and check the figures it reads, or type them in yourself. Then compare them with the shifts you recorded.</p>
          {error && (
            <div className="zc-notice zc-notice--warning" role="alert">
              <AlertTriangle size={18} aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 2 }} />
              <div>
                <p style={{ margin: 0 }}>{error.message}</p>
                {error.retry && (
                  <Button size="sm" variant="tertiary" iconLeft={<RotateCcw size={16} aria-hidden="true" />} onClick={() => upload(lastFile.current)} style={{ marginLeft: "calc(-1 * var(--zc-space-3))" }}>
                    Try again
                  </Button>
                )}
              </div>
            </div>
          )}
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => upload(e.target.files?.[0])} aria-hidden="true" tabIndex={-1} />
          <Button block size="lg" iconLeft={<Upload size={20} aria-hidden="true" />} onClick={() => fileRef.current?.click()}>
            Upload payslip PDF
          </Button>
          <Button block variant="outline" iconLeft={<PencilLine size={18} aria-hidden="true" />} onClick={startManual}>
            Enter the figures by hand
          </Button>
          <p className="zc-privacy-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Your PDF is read once to fill in the figures and is not saved. PDF only, up to 9 MB.</span>
          </p>
        </Stack>
      ) : step === "reading" ? (
        <Stack gap={4} className="zc-reading" aria-live="polite">
          <Cluster gap={3}>
            <Spinner />
            <p style={{ margin: 0 }}>Reading your payslip…</p>
          </Cluster>
          <Button variant="tertiary" onClick={cancelReading}>Cancel</Button>
        </Stack>
      ) : step === "review" ? (
        <Stack gap={5}>
          <p className="zc-text-muted" style={{ margin: 0 }} role="status">
            {fromUpload
              ? `We read ${fromUpload} value${fromUpload === 1 ? "" : "s"} from your payslip. Check each one against the payslip and correct anything that's wrong before comparing.`
              : "Type the figures from your payslip. Only gross pay is needed to compare."}
          </p>
          <Select label="Employer" value={employer} onChange={(e) => changeEmployer(e.target.value)}
            hint={review.employer && !matchEmployer(names, review.employer) ? `Payslip says "${review.employer}". Choose the matching employer.` : undefined}>
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
          <Select
            id="zc-pay-period"
            label="Pay period"
            value={period.type === "payday" ? `payday:${period.payday}` : "range"}
            hint={review.payPeriod ? `Payslip says: ${review.payPeriod}` : "The shifts this payslip pays for"}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "range") setPeriod(defaultPayPeriod([], employer, todayISO()));
              else setPeriod({ type: "payday", payday: v.slice("payday:".length) });
            }}
          >
            {paydays.map((d) => <option key={d} value={`payday:${d}`}>Paid {formatShortDate(d)} {d.slice(0, 4)}</option>)}
            <option value="range">Choose the dates the payslip covers</option>
          </Select>
          {period.type === "range" && (
            <div className="zc-time-row">
              <DateInput id="zc-period-start" label="From" value={period.start || ""} onChange={(e) => setPeriod({ ...period, start: e.target.value })} />
              <DateInput id="zc-period-end" label="To" value={period.end || ""} onChange={(e) => setPeriod({ ...period, end: e.target.value })} />
            </div>
          )}
          <div className="zc-time-row">
            <MoneyInput label="Gross pay" value={review.grossPay} onChange={(e) => setField("grossPay", e.target.value)} error={reviewErr.grossPay} placeholder="0.00" />
            <Input label="Hours paid" optional inputMode="decimal" value={review.hoursPaid} onChange={(e) => setField("hoursPaid", e.target.value)} error={reviewErr.hoursPaid} placeholder={result.expectedHours ? String(result.expectedHours) : "0"} />
          </div>
          <Disclosure
            title="Deductions and net pay"
            summary={["netPay", "incomeTax", "nationalInsurance", "pension", "studentLoan", "taxCode"].some((k) => review[k]) ? "Read from your payslip, check them" : "Optional"}
            defaultOpen={["netPay", "incomeTax", "nationalInsurance", "pension", "studentLoan", "taxCode"].some((k) => review[k])}
          >
            <MoneyInput label="Net pay" optional value={review.netPay} onChange={(e) => setField("netPay", e.target.value)} error={reviewErr.netPay} />
            <MoneyInput label="Income Tax" optional value={review.incomeTax} onChange={(e) => setField("incomeTax", e.target.value)} error={reviewErr.incomeTax} />
            <MoneyInput label="National Insurance" optional value={review.nationalInsurance} onChange={(e) => setField("nationalInsurance", e.target.value)} error={reviewErr.nationalInsurance} />
            <MoneyInput label="Pension" optional value={review.pension} onChange={(e) => setField("pension", e.target.value)} error={reviewErr.pension} />
            <MoneyInput label="Student loan" optional value={review.studentLoan} onChange={(e) => setField("studentLoan", e.target.value)} error={reviewErr.studentLoan} />
            <Input label="Tax code" optional value={review.taxCode} onChange={(e) => setField("taxCode", e.target.value.toUpperCase().slice(0, 10))} />
          </Disclosure>
          <div className="zc-payslip-expected">
            <span>{matched.length} shift{matched.length === 1 ? "" : "s"} recorded for {periodLabel}</span>
            <span className="zc-num">{formatHours(result.expectedHours)} · {formatAmount(result.expectedGross)}</span>
          </div>
        </Stack>
      ) : (
        <PayslipResult
          check={check} matched={matched} employer={employer} periodLabel={periodLabel}
          message={message} copied={copied} onCopy={copyMessage}
          canMarkPaid={!!onMarkPaid} marking={marking} marked={marked} onMarkPaid={markPaid}
          onEdit={() => setStep("review")}
        />
      )}
    </Sheet>
  );
}

const RESULT_COPY = {
  matched: { tone: "success", title: () => "This payslip matches your recorded shifts" },
  partial: { tone: "warning", title: (g) => (g.status === "match" ? "The pay matches, but the hours are different" : "The hours match, but the pay is different") },
  difference: { tone: "warning", title: () => "This payslip does not match the earnings recorded in Zero" },
};

/** One compared figure: recorded, payslip and the difference with its size. */
function CompareRow({ label, recorded, payslip, diff, pctDiff, status, format, note, recordedLabel = "Recorded" }) {
  const word = status === "match" ? "Matches" : status === "differ" ? "Differs" : status === "info" ? "For information" : "Not on payslip";
  const tone = status === "match" ? "success" : status === "differ" ? "warning" : "neutral";
  return (
    <li className="zc-compare__row">
      <div className="zc-compare__head">
        <span className="zc-compare__label">{label}</span>
        <Badge tone={tone}>{word}</Badge>
      </div>
      <div className="zc-compare__values zc-num">
        <span><span className="zc-compare__k">{recordedLabel}</span>{recorded === null ? "—" : format(recorded)}</span>
        <span><span className="zc-compare__k">Payslip</span>{payslip === null ? "—" : format(payslip)}</span>
        <span>
          <span className="zc-compare__k">Difference</span>
          {diff === null ? "—" : Math.abs(diff) < 0.005 ? "None" : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${format(Math.abs(diff))}${pctDiff !== null && pctDiff !== undefined && diff !== 0 ? ` (${pctDiff > 0 ? "+" : "−"}${Math.abs(pctDiff)}%)` : ""}`}
        </span>
      </div>
      {note && <p className="zc-compare__note">{note}</p>}
    </li>
  );
}

function PayslipResult({ check, matched, employer, periodLabel, message, copied, onCopy, canMarkPaid, marking, marked, onMarkPaid, onEdit }) {
  const { result, checks, reasons, action } = check;
  const g = checks.gross;
  const h = checks.hours;
  const r = checks.rate;
  const d = checks.deductions;
  const unpaid = matched.filter((s) => !s.paid).length;

  if (result === "unverifiable") {
    return (
      <Stack gap={4}>
        <div><StatusChip status="unverifiable" /></div>
        <p style={{ margin: 0, fontWeight: 600 }}>
          {check.recorded.shiftCount === 0 ? `No ${employer} shifts are recorded for ${periodLabel}.` : "The payslip's gross pay hasn't been entered."}
        </p>
        <div className="zc-next">
          <p className="zc-field__label" style={{ margin: 0 }}>Recommended next step</p>
          <p style={{ margin: 0 }}>{action.text}</p>
          <Button variant="outline" onClick={onEdit}>{check.recorded.shiftCount === 0 ? "Change the pay period" : "Enter the figures"}</Button>
        </div>
      </Stack>
    );
  }

  const copy = RESULT_COPY[result];
  const magnitude = g.status === "differ"
    ? `${formatAmount(Math.abs(g.diff))} ${g.diff < 0 ? "less" : "more"} than the ${formatAmount(g.recorded)} you recorded${g.pct !== null ? ` (${Math.abs(g.pct)}%)` : ""}.`
    : h.status === "differ"
      ? `${formatHours(Math.abs(h.diff))} ${h.diff < 0 ? "fewer" : "more"} hours than the ${formatHours(h.recorded)} you recorded.`
      : `Gross pay is within £1 of what you recorded${h.status === "match" ? " and the hours match" : ""}.`;

  return (
    <Stack gap={5}>
      <div className={`zc-notice zc-notice--${copy.tone}`} role="status">
        {result === "matched" ? <Check size={20} aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 2 }} /> : <AlertTriangle size={20} aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 2 }} />}
        <div>
          <StatusChip status={result} />
          <p style={{ margin: "var(--zc-space-2) 0 0", fontWeight: 600 }}>{copy.title(g)}</p>
          <p style={{ margin: "var(--zc-space-1) 0 0" }} className="zc-num">{magnitude}</p>
        </div>
      </div>

      <section aria-labelledby="payslip-compare">
        <h3 className="zc-field__label" id="payslip-compare" style={{ margin: "0 0 var(--zc-space-2)" }}>Recorded in Zero and on the payslip</h3>
        <ul className="zc-compare">
          <CompareRow label="Gross pay" recorded={g.recorded} payslip={g.payslip} diff={g.diff} pctDiff={g.pct} status={g.status} format={formatAmount} />
          <CompareRow label="Hours" recorded={h.recorded} payslip={h.payslip} diff={h.diff} pctDiff={h.pct} status={h.status} format={formatHours}
            note={h.status === "missing" ? "Add the hours from the payslip to compare them." : null} />
          {r.payslip !== null && (
            <CompareRow label="Hourly rate" recorded={r.recorded} payslip={r.payslip} diff={r.diff} status={r.status} format={(v) => `${formatAmount(v)}/h`} />
          )}
          {(d.payslip !== null || d.recorded !== null) && (
            <CompareRow label="Tax, NI and pension" recordedLabel="Zero estimate" recorded={d.recorded} payslip={d.payslip} diff={d.diff} status="info" format={formatAmount}
              note="Zero's figure is an estimate (this period's share of your tax year estimate), so it doesn't affect the result." />
          )}
        </ul>
        {check.otherDeductions !== null && (
          <p className="zc-compare__note">Net pay is {formatAmount(Math.abs(check.otherDeductions))} {check.otherDeductions > 0 ? "lower" : "higher"} than gross minus the listed deductions, so the payslip may show other deductions or additions.</p>
        )}
      </section>

      {reasons.length > 0 && (
        <section aria-labelledby="payslip-reasons">
          <h3 className="zc-field__label" id="payslip-reasons" style={{ margin: "0 0 var(--zc-space-2)" }}>Possible reasons</h3>
          <ul className="zc-reasons">{reasons.map((x) => <li key={x.key}>{x.text}</li>)}</ul>
        </section>
      )}

      <section className="zc-next" aria-labelledby="payslip-next">
        <h3 className="zc-field__label" id="payslip-next" style={{ margin: 0 }}>Recommended next step</h3>
        <p style={{ margin: 0 }}>{action.text}</p>
        {marked && <p className="zc-next__done" role="status"><Check size={18} aria-hidden="true" /> Shifts marked as paid.</p>}
        {!marked && action.key === "mark_paid" && canMarkPaid && (
          <Button onClick={onMarkPaid} loading={marking} iconLeft={<Check size={18} aria-hidden="true" />}>Mark {unpaid} shift{unpaid === 1 ? "" : "s"} as paid</Button>
        )}
        {message && (
          <Button variant="outline" iconLeft={copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} onClick={onCopy}>
            {copied ? "Message copied" : "Copy a message to payroll"}
          </Button>
        )}
      </section>

      <Disclosure title={`Shifts compared (${matched.length})`} summary={periodLabel}>
        <ul className="zc-owed">
          {matched.map((s) => (
            <li key={s.id} className="zc-owed__row">
              <span className="zc-owed__text">
                <span className="zc-owed__title">{formatShortDate(s.date)}{s.start && s.end ? ` · ${s.start}–${s.end}` : ""}</span>
                <span className="zc-text-muted zc-num" style={{ fontSize: "var(--zc-text-small)" }}>{formatHours(s.hours)} · {s.paid ? "marked paid" : "not marked paid"}</span>
              </span>
              <span className="zc-num zc-owed__amount">{formatAmount(s.earnings)}</span>
            </li>
          ))}
        </ul>
      </Disclosure>

      <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-micro)" }}>This compares the payslip with the shifts you recorded. Your employer's payroll has the final word.</p>
    </Stack>
  );
}
