// Add / edit shift (ZC 050: fast shift entry).
// Employer, date, start and end come first; a returning user gets their last
// employer with its known rate, times, workplace and travel already filled.
// The live estimate sits beside the primary button so it is visible before
// saving. Everything optional lives under "More details".
// Saving still goes through App.jsx handleSave with the same payload shape.
// ZC 150: saved workplaces show up front as one tap chips; postcode search
// and "Save as workplace" live in the Workplace section. The shift still
// stores the address as text, so travel works exactly as before.
import { useState, useEffect, useRef, useMemo } from "react";
import { CalendarPlus, ChevronDown, MapPin, MoonStar, Plus } from "lucide-react";
import { getDistance, estimateTravelCost, attachAutocomplete } from "../utils/mapsUtils";
import { downloadShiftICS } from "../utils/calendar";
import { Sheet, Button, Input, MoneyInput, Select, DateInput, TimeInput, Textarea, MoneyDisplay } from "./ui";
import { calcHours, shiftEarnings, realHourlyRate } from "../lib/finance/shifts";
import { paidHours } from "../lib/finance/timesheet";
import { todayISO } from "../lib/finance/dates";
import { formatAmount, formatHours } from "../lib/format";
import {
  recentEmployers, initialNewShift, formFromShift, applyEmployer, quickDates,
} from "../lib/shiftDefaults";
import { validateShift, parseMoney, firstInvalid, normaliseForSave } from "../lib/shiftValidation";
import { applyWorkplace, workplaceForAddress, travelForAddress } from "../lib/workplaces";
import PostcodeLookup from "./PostcodeLookup";
import { displayAddress } from "../lib/postcode";

// Stable ids so a failed save can move focus to the first problem.
const IDS = { date: "zc-shift-date", start: "zc-shift-start", end: "zc-shift-end", rate: "zc-shift-rate", travelCost: "zc-shift-travel", payday: "zc-shift-payday", actualStart: "zc-shift-actual-start", actualEnd: "zc-shift-actual-end", breakMinutes: "zc-shift-break" };
const DETAIL_ONLY = new Set(["travelCost", "payday", "actualStart", "actualEnd", "breakMinutes"]);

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

export default function AddShiftForm({ editingShift, homeAddress, lastWorkAddress, shifts = [], employers = [], workplaces = [], autoTravel = true, onAddEmployer, onSaveWorkplace, onSave, onClose, saving, saveError, lookupPostcode }) {
  const today = todayISO();
  const editing = !!editingShift;
  const [form, setForm] = useState(() =>
    editing ? formFromShift(editingShift) : initialNewShift({ shifts, employers, today, lastWorkAddress }),
  );
  const touched = useRef(new Set());
  // Travel filled by an estimate (not typed): belongs to that address, so a
  // new address may replace it.
  const estimated = useRef(new Set());
  const recent = useMemo(() => recentEmployers(shifts, employers, 4), [shifts, employers]);
  const [pickerOpen, setPickerOpen] = useState(() => recent.length === 0 || (editing && !!form.employer && !recent.some((e) => e.name === form.employer)));
  const [moreOpen, setMoreOpen] = useState(editing);
  // Inline validation (ZC 051): a field's message shows once the user has
  // left it, or after they try to save. Nothing shouts while they type.
  const [submitted, setSubmitted] = useState(false);
  const [blurred, setBlurred] = useState(() => new Set());
  // Field to focus after a failed save; the counter makes sure a render (and
  // the focus effect) follows every failed save, even an identical one.
  const focusTarget = useRef(null);
  const [focusRequest, setFocusRequest] = useState(0);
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
  // The last postcode match picked, so "Save as workplace" can keep its
  // name, postcode and coordinates.
  const [picked, setPicked] = useState(null);
  const [wpForm, setWpForm] = useState(null); // { name, error, busy } while saving a workplace

  // After a failed save, move focus to the first problem.
  useEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(IDS[focusTarget.current])?.focus();
    focusTarget.current = null;
  }, [focusRequest]);

  useEffect(() => {
    if (moreOpen) attachAutocomplete(workAddressRef.current, (address) => setForm((f) => ({ ...f, workAddress: address })));
  }, [moreOpen]);

  const set = (patch) => {
    Object.keys(patch).forEach((k) => touched.current.add(k));
    setForm((f) => ({ ...f, ...patch }));
  };

  // Put an address on the shift (saved workplace or postcode match). Travel
  // comes from the last shift at that address, or is cleared.
  const pickAddress = (place) => {
    touched.current.add("workAddress");
    for (const f of estimated.current) touched.current.delete(f);
    estimated.current.clear();
    const next = applyWorkplace(form, place, { shifts, touched: touched.current });
    setForm(next);
    setWpForm(null);
    // New address with no travel on record: estimate it straight away when
    // the user has "Auto estimate journey cost" on (Profile, default on).
    const known = travelForAddress(place.address, shifts);
    if (!known && autoTravel && homeAddress && place.address !== form.workAddress && !touched.current.has("travelCost")) {
      handleEstimate(place.address, next.travelMode);
    }
  };

  const saveWorkplace = async () => {
    const address = form.workAddress.trim();
    const fromLookup = picked && picked.address === address ? picked : null;
    setWpForm((w) => ({ ...w, busy: true, error: "" }));
    let res;
    try {
      res = await onSaveWorkplace({ name: wpForm.name, address, postcode: fromLookup?.postcode, lat: fromLookup?.lat, lng: fromLookup?.lng });
    } catch {
      res = { error: "Couldn't save that workplace. Try again." };
    }
    if (res?.error) setWpForm((w) => ({ ...w, busy: false, error: res.error }));
    else setWpForm(null);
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

  const handleEstimate = async (addressArg, modeArg) => {
    const manual = typeof addressArg !== "string";
    const address = manual ? form.workAddress.trim() : addressArg;
    const mode = modeArg || form.travelMode;
    const mark = (fields) => {
      // As before ZC 150, an estimate counts as a change the user made, so
      // switching employer won't wipe it; it can still be replaced by a new address.
      for (const f of fields) { touched.current.add(f); estimated.current.add(f); }
    };
    setEstError("");
    setEstInfo("");
    if (!homeAddress) { setEstError("Add your home address in Settings first, then come back here."); return; }
    if (!address) { setEstError("Type the workplace address first."); return; }
    setEstBusy(true);
    try {
      const result = await getDistance(homeAddress, address, mode);
      const cost = estimateTravelCost(result.distanceKm, mode, result.fare);
      if (cost != null) {
        mark(["travelCost", "distanceKm"]);
        setForm((f) => ({ ...f, travelCost: String(cost), distanceKm: result.distanceKm }));
        setEstInfo(mode === "walking"
          ? `${result.distanceKm} km each way, about ${result.durationText} on foot. No travel cost.`
          : `${result.distanceKm} km each way, about ${result.durationText}. Round trip estimate filled in below.`);
      } else {
        mark(["distanceKm"]);
        setForm((f) => ({ ...f, distanceKm: result.distanceKm }));
        setEstInfo(`${result.distanceKm} km each way, about ${result.durationText}. Google doesn't know the fare here, so type your usual return fare into Travel cost.`);
      }
    } catch (err) {
      setEstError(err.message || "Something went wrong looking that up.");
    }
    setEstBusy(false);
  };

  // Paid hours (ZC 175): actual time or scheduled time, less any break.
  const hours = paidHours(form);
  const scheduledHours = calcHours(form.start, form.end);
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
  const detailErrors = ["travelCost", "payday", "actualStart", "actualEnd", "breakMinutes"].filter((f) => err(f)).length + (!showRateUpFront && err("rate") ? 1 : 0);

  const submit = (e) => {
    e?.preventDefault();
    setSubmitted(true);
    const first = firstInvalid(errors);
    if (first) {
      if (first === "rate" && !showRateUpFront) setMoreOpen(true);
      if (DETAIL_ONLY.has(first)) setMoreOpen(true);
      focusTarget.current = first;
      setFocusRequest((n) => n + 1);
      return;
    }
    onSave(normaliseForSave(form));
  };

  const summary = [
    rate > 0 && `${formatAmount(rate)}/h`,
    travel > 0 && `${formatAmount(travel)} travel`,
    form.workAddress && (workplaceForAddress(workplaces, form.workAddress)?.name || "workplace set"),
    form.payday && "payday set",
    form.actualStart && form.actualEnd && "actual times",
    form.breakMinutes && "break",
    form.paid && "paid",
    form.notes && "notes",
  ].filter(Boolean).join(" · ");

  const inRecent = recent.some((e) => e.name === form.employer);
  const currentWorkplace = workplaceForAddress(workplaces, form.workAddress);
  const canSaveWorkplace = !!onSaveWorkplace && !!form.workAddress.trim() && !currentWorkplace;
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

        {/* Saved workplaces: one tap fills the address (ZC 150) */}
        {workplaces.length > 0 && (
          <fieldset className="zc-fieldset">
            <legend className="zc-field__label">Workplace</legend>
            <div className="zc-chip-row">
              {workplaces.map((w) => (
                <Chip key={w.id} pressed={currentWorkplace?.id === w.id} onClick={() => pickAddress(w)}>
                  {w.name}
                </Chip>
              ))}
            </div>
            {form.workAddress && (
              <p className="zc-field__hint" style={{ display: "flex", alignItems: "flex-start", gap: "var(--zc-space-1)" }}>
                <MapPin size={13} aria-hidden="true" style={{ marginTop: 2, flex: "0 0 auto" }} />
                <span>{displayAddress(form.workAddress)}</span>
              </p>
            )}
          </fieldset>
        )}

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
          <p className="zc-field__hint zc-num" style={{ marginTop: "var(--zc-space-2)", display: "flex", alignItems: "center", gap: "var(--zc-space-1)" }}>
            {scheduledHours > 0 && formatHours(scheduledHours)}
            {scheduledHours > 0 && overnight && <><span aria-hidden="true">·</span><MoonStar size={13} aria-hidden="true" /> Ends next day</>}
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
                <span className="zc-field__error" style={{ marginTop: "var(--zc-space-1)" }}>{detailErrors === 1 ? "1 detail needs fixing" : `${detailErrors} details need fixing`}</span>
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
              <div className="zc-field zc-workplace-field">
                <PostcodeLookup
                  label="Workplace postcode"
                  idPrefix="zc-work-postcode"
                  lookup={lookupPostcode}
                  onSelect={(o) => { setPicked(o); pickAddress({ address: o.address }); }}
                  onManual={() => workAddressRef.current?.focus()}
                />
                <Input
                  ref={workAddressRef}
                  label="Workplace address"
                  optional
                  value={form.workAddress}
                  onChange={(e) => set({ workAddress: e.target.value })}
                  placeholder="Where is the shift?"
                  hint={currentWorkplace ? `Saved as ${currentWorkplace.name}` : undefined}
                />
                {/* The box is one line (it carries Google's address suggestions),
                    so the full address is also shown here, wrapping. */}
                {form.workAddress.trim() && (
                  <p className="zc-field__hint zc-address-full" data-testid="work-address-full">
                    <MapPin size={13} aria-hidden="true" />
                    <span>{displayAddress(form.workAddress)}</span>
                  </p>
                )}
                {canSaveWorkplace && !wpForm && (
                  <Button variant="tertiary" onClick={() => setWpForm({ name: picked && picked.address === form.workAddress.trim() && picked.name ? picked.name : form.employer || "", error: "", busy: false })} iconLeft={<Plus size={18} aria-hidden="true" />}>
                    Save as workplace
                  </Button>
                )}
                {canSaveWorkplace && wpForm && (
                  <div className="zc-subform">
                    <Input label="Workplace name" value={wpForm.name} onChange={(e) => setWpForm((w) => ({ ...w, name: e.target.value, error: "" }))} placeholder="Tesco Glasgow" error={wpForm.error || undefined} autoFocus />
                    <div className="zc-subform__actions">
                      <Button onClick={saveWorkplace} loading={wpForm.busy}>Save workplace</Button>
                      <Button variant="tertiary" onClick={() => setWpForm(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
                <fieldset className="zc-fieldset" style={{ marginTop: "var(--zc-space-3)" }}>
                  <legend className="zc-field__label">Getting there</legend>
                  <div className="zc-chip-row">
                    {MODES.map((m) => (
                      <Chip key={m.id} pressed={form.travelMode === m.id} onClick={() => set({ travelMode: m.id })}>{m.label}</Chip>
                    ))}
                  </div>
                </fieldset>
                <Button variant="secondary" onClick={() => handleEstimate()} loading={estBusy} style={{ marginTop: "var(--zc-space-3)" }}>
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
              {/* ZC 175: what actually happened, for the timesheet. Optional. */}
              <fieldset className="zc-fieldset">
                <legend className="zc-field__label">What actually happened <span className="zc-field__optional">(optional)</span></legend>
                <div className="zc-time-row">
                  <TimeInput id={IDS.actualStart} label="Clocked in" value={form.actualStart || ""} onChange={(e) => set({ actualStart: e.target.value })} onBlur={leave("actualStart")} error={err("actualStart")} />
                  <TimeInput id={IDS.actualEnd} label="Clocked out" value={form.actualEnd || ""} onChange={(e) => set({ actualEnd: e.target.value })} onBlur={leave("actualEnd")} error={err("actualEnd")} />
                </div>
                <Input id={IDS.breakMinutes} label="Unpaid break, minutes" inputMode="numeric" value={form.breakMinutes || ""} onChange={(e) => set({ breakMinutes: e.target.value.replace(/[^0-9]/g, "").slice(0, 4) })} onBlur={leave("breakMinutes")} error={err("breakMinutes")} placeholder="0" hint="Pay is worked out on the actual time, less the break, when you add them." />
              </fieldset>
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
