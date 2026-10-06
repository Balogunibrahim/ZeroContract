// Add / edit shift (ZC 050: fast shift entry).
// Employer, date, start and end come first; a returning user gets their last
// employer with its known rate, times, workplace and travel already filled.
// The live estimate sits beside the primary button so it is visible before
// saving. Everything optional lives under "More details".
// Saving still goes through App.jsx handleSave with the same payload shape.
import { useState, useEffect, useRef, useMemo } from "react";
import { CalendarPlus, ChevronDown, MoonStar, Plus } from "lucide-react";
import { getDistance, estimateTravelCost, attachAutocomplete } from "../utils/mapsUtils";
import { downloadShiftICS } from "../utils/calendar";
import { Sheet, Button, Input, MoneyInput, Select, DateInput, TimeInput, Textarea, MoneyDisplay } from "./ui";
import { calcHours, shiftEarnings, realHourlyRate } from "../lib/finance/shifts";
import { todayISO } from "../lib/finance/dates";
import { formatAmount, formatHours } from "../lib/format";
import {
  recentEmployers, initialNewShift, formFromShift, applyEmployer, quickDates,
} from "../lib/shiftDefaults";
import { validateShift, parseMoney, firstInvalid, normaliseForSave } from "../lib/shiftValidation";

// Stable ids so a failed save can move focus to the first problem.
const IDS = { date: "zc-shift-date", start: "zc-shift-start", end: "zc-shift-end", rate: "zc-shift-rate", travelCost: "zc-shift-travel", payday: "zc-shift-payday" };
const DETAIL_ONLY = new Set(["travelCost", "payday"]);

const MODES = [
  { id: "driving", label: "Drive" },
  { id: "transit", label: "Bus / train" },
  { id: "walking", label: "Walk" },
];
const OTHER = "__other";
const NEW = "__new";
const FORM_ID = "zc-shift-form";
const newId = () => ((typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()));

function Chip({ pressed, onClick, children, ...rest }) {
  return (
    <button type="button" className="zc-chip" aria-pressed={pressed} onClick={onClick} {...rest}>
      {children}
    </button>
  );
}

/** Live estimate shown next to the primary button. */
export function ShiftEstimate({ hours, rate, travel }) {
  if (!(rate > 0)) {
    return <p className="zc-shift-estimate zc-shift-estimate--empty">Add an hourly rate to see what this shift pays.</p>;
  }
  if (!(hours > 0)) {
    return <p className="zc-shift-estimate zc-shift-estimate--empty">Set a start and end time to see what this shift pays.</p>;
  }
  const gross = shiftEarnings(hours, rate);
  const real = realHourlyRate(gross, travel, hours);
  return (
    <div className="zc-shift-estimate" aria-live="polite">
      <div>
        <p className="zc-eyebrow">This shift pays</p>
        <MoneyDisplay amount={gross} size="lg" />
      </div>
      <p className="zc-shift-estimate__detail zc-num">
        {formatHours(hours)} × {formatAmount(rate)}/h · before tax
        {travel > 0 && (
          <>
            <br />
            {formatAmount(travel)} travel · {formatAmount(real)}/h real rate
          </>
        )}
      </p>
    </div>
  );
}

export default function AddShiftForm({ editingShift, homeAddress, lastWorkAddress, shifts = [], employers = [], onAddEmployer, onSave, onClose, saving, saveError }) {
  const today = todayISO();
  const editing = !!editingShift;
  const [form, setForm] = useState(() =>
    editing ? formFromShift(editingShift) : initialNewShift({ shifts, employers, today, lastWorkAddress }),
  );
  const touched = useRef(new Set());
  const recent = useMemo(() => recentEmployers(shifts, employers, 4), [shifts, employers]);
  const [pickerOpen, setPickerOpen] = useState(() => recent.length === 0 || (editing && !!form.employer && !recent.some((e) => e.name === form.employer)));
  const [moreOpen, setMoreOpen] = useState(editing);
  // Inline validation (ZC 051): a field's message shows once the user has
  // left it, or after they try to save. Nothing shouts while they type.
  const [submitted, setSubmitted] = useState(false);
  const [blurred, setBlurred] = useState(() => new Set());
  const [focusTarget, setFocusTarget] = useState(null);
  // Rate shows up front when we don't know it; once shown it stays put.
  const [rateUpFront, setRateUpFront] = useState(() => !(parseMoney(form.rate) > 0));

  const [estBusy, setEstBusy] = useState(false);
  const [estError, setEstError] = useState("");
  const [estInfo, setEstInfo] = useState("");
  const [addingEmp, setAddingEmp] = useState(false);
  const [newEmp, setNewEmp] = useState({ name: "", rate: "" });
  const [empErr, setEmpErr] = useState("");
  const [empBusy, setEmpBusy] = useState(false);
  const workAddressRef = useRef(null);

  useEffect(() => {
    if (!focusTarget) return;
    document.getElementById(IDS[focusTarget])?.focus();
    setFocusTarget(null); // eslint-disable-line react-hooks/set-state-in-effect
  }, [focusTarget]);

  useEffect(() => {
    if (moreOpen) attachAutocomplete(workAddressRef.current, (address) => setForm((f) => ({ ...f, workAddress: address })));
  }, [moreOpen]);

  const set = (patch) => {
    Object.keys(patch).forEach((k) => touched.current.add(k));
    setForm((f) => ({ ...f, ...patch }));
  };

  const chooseEmployer = (name) => {
    const next = applyEmployer(form, name, { shifts, employers, touched: touched.current, rateOnly: editing });
    setForm(next);
    if (!(parseMoney(next.rate) > 0)) setRateUpFront(true);
  };

  const saveNewEmployer = async () => {
    setEmpErr("");
    const name = newEmp.name.trim();
    const rate = parseMoney(newEmp.rate);
    if (!name) { setEmpErr("Give the employer a name."); return; }
    if (rate === null) { setEmpErr("Set an hourly rate for this employer."); return; }
    if (Number.isNaN(rate) || rate <= 0) { setEmpErr("Enter the rate as a number more than £0, like 12.50."); return; }
    if (employers.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
      setEmpErr("You already have an employer with that name.");
      return;
    }
    setEmpBusy(true);
    try {
      await onAddEmployer({ id: newId(), name, rate });
      setForm((f) => ({ ...applyEmployer(f, name, { shifts, employers, touched: touched.current, rateOnly: editing }), rate: String(rate) }));
      setNewEmp({ name: "", rate: "" });
      setAddingEmp(false);
    } catch {
      setEmpErr("Couldn't save that employer. Try again.");
    }
    setEmpBusy(false);
  };

  const handleEstimate = async () => {
    setEstError("");
    setEstInfo("");
    if (!homeAddress) { setEstError("Add your home address in Settings first, then come back here."); return; }
    if (!form.workAddress.trim()) { setEstError("Type the workplace address first."); return; }
    setEstBusy(true);
    try {
      const result = await getDistance(homeAddress, form.workAddress.trim(), form.travelMode);
      const cost = estimateTravelCost(result.distanceKm, form.travelMode, result.fare);
      if (cost != null) {
        set({ travelCost: String(cost), distanceKm: result.distanceKm });
        setEstInfo(form.travelMode === "walking"
          ? `${result.distanceKm} km each way, about ${result.durationText} on foot. No travel cost.`
          : `${result.distanceKm} km each way, about ${result.durationText}. Round trip estimate filled in below.`);
      } else {
        set({ distanceKm: result.distanceKm });
        setEstInfo(`${result.distanceKm} km each way, about ${result.durationText}. Google doesn't know the fare here, so type your usual return fare into Travel cost.`);
      }
    } catch (err) {
      setEstError(err.message || "Something went wrong looking that up.");
    }
    setEstBusy(false);
  };

  const hours = calcHours(form.start, form.end);
  const rateNum = parseMoney(form.rate);
  const travelNum = parseMoney(form.travelCost);
  const rate = rateNum > 0 ? rateNum : 0;
  const travel = travelNum > 0 ? travelNum : 0;
  const overnight = form.start && form.end && form.end < form.start;
  const showRateUpFront = rateUpFront || !(rate > 0);

  const { errors, warnings } = validateShift(form);
  const show = (f) => submitted || blurred.has(f);
  const err = (f) => (show(f) ? errors[f] : undefined);
  const warn = (f) => (show(f) ? warnings[f] : undefined);
  const leave = (f) => () => setBlurred((b) => (b.has(f) ? b : new Set(b).add(f)));
  const detailErrors = ["travelCost", "payday"].filter((f) => err(f)).length + (!showRateUpFront && err("rate") ? 1 : 0);

  const submit = (e) => {
    e?.preventDefault();
    setSubmitted(true);
    const first = firstInvalid(errors);
    if (first) {
      if (first === "rate" && !showRateUpFront) setMoreOpen(true);
      if (DETAIL_ONLY.has(first)) setMoreOpen(true);
      setFocusTarget(first);
      return;
    }
    onSave(normaliseForSave(form));
  };

  const summary = [
    rate > 0 && `${formatAmount(rate)}/h`,
    travel > 0 && `${formatAmount(travel)} travel`,
    form.workAddress && "workplace set",
    form.payday && "payday set",
    form.paid && "paid",
    form.notes && "notes",
  ].filter(Boolean).join(" · ");

  const inRecent = recent.some((e) => e.name === form.employer);
  const selectValue = form.employer && !employers.some((e) => e.name === form.employer) ? OTHER : form.employer;

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? "Edit shift" : "Add shift"}
      className="zc-dialog--form"
      footer={
        <>
          <ShiftEstimate hours={hours} rate={rate} travel={travel} />
          {saveError && <p className="zc-field__error" role="alert">{saveError}</p>}
          <Button type="submit" form={FORM_ID} block size="lg" raised loading={saving}>
            {editing ? "Save changes" : "Add shift"}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="zc-shift-form">
        {/* 1. Employer */}
        <fieldset className="zc-fieldset">
          <legend className="zc-field__label">Employer</legend>
          {recent.length > 0 && (
            <div className="zc-chip-row">
              {recent.map((e) => (
                <Chip key={e.name} pressed={!pickerOpen && form.employer === e.name} onClick={() => { setPickerOpen(false); setAddingEmp(false); chooseEmployer(e.name); }}>
                  {e.name}
                </Chip>
              ))}
              <Chip pressed={pickerOpen || (!!form.employer && !inRecent)} onClick={() => setPickerOpen(true)}>
                Other
              </Chip>
            </div>
          )}
          {(pickerOpen || recent.length === 0) && !addingEmp && (
            <Select
              label={recent.length ? "Choose employer" : "Employer"}
              className="zc-visually-hidden-label"
              value={selectValue}
              onChange={(e) => {
                const v = e.target.value;
                if (v === NEW) { setEmpErr(""); setAddingEmp(true); }
                else if (v !== OTHER) chooseEmployer(v);
              }}
            >
              <option value="">No employer / one off</option>
              {selectValue === OTHER && <option value={OTHER}>{form.employer}</option>}
              {employers.map((e) => (
                <option key={e.id || e.name} value={e.name}>{e.name} · £{e.rate}/h</option>
              ))}
              <option value={NEW}>+ Add new employer…</option>
            </Select>
          )}
          {addingEmp && (
            <div className="zc-subform">
              <Input label="Employer name" value={newEmp.name} onChange={(e) => setNewEmp((n) => ({ ...n, name: e.target.value }))} autoFocus />
              <MoneyInput label="Hourly rate" value={newEmp.rate} onChange={(e) => setNewEmp((n) => ({ ...n, rate: e.target.value }))} placeholder="12.50" error={empErr || undefined} />
              <div className="zc-subform__actions">
                <Button onClick={saveNewEmployer} loading={empBusy} iconLeft={<Plus size={18} aria-hidden="true" />}>Save employer</Button>
                <Button variant="tertiary" onClick={() => { setAddingEmp(false); setEmpErr(""); setNewEmp({ name: "", rate: "" }); }}>Cancel</Button>
              </div>
            </div>
          )}
        </fieldset>

        {/* 2. Date */}
        <fieldset className="zc-fieldset">
          <legend className="zc-field__label">Date</legend>
          <div className="zc-chip-row">
            {quickDates(today).map((d) => (
              <Chip key={d.label} pressed={form.date === d.value} onClick={() => set({ date: d.value })}>{d.label}</Chip>
            ))}
          </div>
          <DateInput id={IDS.date} label="Shift date" className="zc-visually-hidden-label" value={form.date} onChange={(e) => set({ date: e.target.value })} onBlur={leave("date")} error={err("date")} required />
        </fieldset>

        {/* 3 and 4. Start and end */}
        <div>
          <div className="zc-time-row">
            <TimeInput id={IDS.start} label="Start" value={form.start} onChange={(e) => set({ start: e.target.value })} onBlur={leave("start")} error={err("start")} />
            <TimeInput id={IDS.end} label="End" value={form.end} onChange={(e) => set({ end: e.target.value })} onBlur={leave("end")} error={err("end")} warning={warn("end")} />
          </div>
          <p className="zc-field__hint zc-num" style={{ marginTop: "var(--zc-space-2)", display: "flex", alignItems: "center", gap: 6 }}>
            {hours > 0 && formatHours(hours)}
            {hours > 0 && overnight && <><span aria-hidden="true">·</span><MoonStar size={13} aria-hidden="true" /> Ends next day</>}
          </p>
        </div>

        {/* Rate up front only when we don't already know it */}
        {showRateUpFront && (
          <MoneyInput
            id={IDS.rate}
            label="Hourly rate"
            value={form.rate}
            onChange={(e) => { set({ rate: e.target.value }); setRateUpFront(true); }}
            onBlur={leave("rate")}
            placeholder="12.50"
            error={err("rate")}
            warning={warn("rate")}
            hint={form.employer && !employers.some((e) => e.name === form.employer) ? "Saved for this employer next time" : undefined}
          />
        )}

        {/* Optional details */}
        <div className="zc-disclosure">
          <button type="button" className="zc-disclosure__toggle" aria-expanded={moreOpen} aria-controls="zc-shift-more" onClick={() => setMoreOpen((o) => !o)}>
            <span>
              <span className="zc-disclosure__title">More details</span>
              <span className="zc-disclosure__summary">{summary || "Optional: rate, travel, payday, notes, workplace"}</span>
              {detailErrors > 0 && !moreOpen && (
                <span className="zc-field__error" style={{ marginTop: 4 }}>{detailErrors === 1 ? "1 detail needs fixing" : `${detailErrors} details need fixing`}</span>
              )}
            </span>
            <ChevronDown size={20} aria-hidden="true" className="zc-disclosure__chevron" />
          </button>
          {moreOpen && (
            <div id="zc-shift-more" className="zc-disclosure__body">
              {!showRateUpFront && (
                <MoneyInput
                  id={IDS.rate}
                  label="Hourly rate"
                  value={form.rate}
                  onChange={(e) => set({ rate: e.target.value })}
                  onBlur={leave("rate")}
                  error={err("rate")}
                  warning={warn("rate")}
                  hint={form.employer ? `Known rate for ${form.employer}, change it for this shift if needed` : undefined}
                />
              )}
              <div className="zc-field">
                <Input
                  ref={workAddressRef}
                  label="Workplace"
                  optional
                  value={form.workAddress}
                  onChange={(e) => set({ workAddress: e.target.value })}
                  placeholder="Where is the shift?"
                />
                <fieldset className="zc-fieldset" style={{ marginTop: "var(--zc-space-3)" }}>
                  <legend className="zc-field__label">Getting there</legend>
                  <div className="zc-chip-row">
                    {MODES.map((m) => (
                      <Chip key={m.id} pressed={form.travelMode === m.id} onClick={() => set({ travelMode: m.id })}>{m.label}</Chip>
                    ))}
                  </div>
                </fieldset>
                <Button variant="secondary" onClick={handleEstimate} loading={estBusy} style={{ marginTop: "var(--zc-space-3)" }}>
                  Estimate travel
                </Button>
                {estInfo && <p className="zc-field__hint" role="status">{estInfo}</p>}
                {estError && <p className="zc-field__error" role="alert">{estError}</p>}
              </div>
              <MoneyInput id={IDS.travelCost} label="Travel cost, round trip" optional value={form.travelCost} onChange={(e) => set({ travelCost: e.target.value })} onBlur={leave("travelCost")} error={err("travelCost")} placeholder="0.00" hint="Fuel, fares or parking for getting there and back" />
              <DateInput id={IDS.payday} label="Payday" optional value={form.payday} onChange={(e) => set({ payday: e.target.value })} onBlur={leave("payday")} error={err("payday")} warning={warn("payday")} hint="When you expect to be paid for this shift" />
              <div className="zc-switch-row">
                <span>
                  <span className="zc-switch-row__title" id="zc-paid-label">Already paid</span>
                  <span className="zc-field__hint">Mark this shift as settled</span>
                </span>
                <button type="button" role="switch" aria-checked={form.paid} aria-labelledby="zc-paid-label" className="zc-switch" onClick={() => set({ paid: !form.paid })}>
                  <span className="zc-switch__thumb" />
                </button>
              </div>
              <Textarea label="Notes" optional value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Anything to remember about this shift" rows={3} />
              <Button
                variant="outline"
                iconLeft={<CalendarPlus size={18} aria-hidden="true" />}
                onClick={() => {
                  if (!form.date || !form.start) return;
                  downloadShiftICS(
                    { id: editingShift?.id, date: form.date, start: form.start, end: form.end, hours, rate, notes: form.notes, workAddress: form.workAddress, employer: form.employer },
                    form.employer || "Shift",
                  );
                }}
              >
                Add a reminder to your calendar
              </Button>
            </div>
          )}
        </div>
      </form>
    </Sheet>
  );
}
