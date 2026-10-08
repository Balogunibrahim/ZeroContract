import { useState, useEffect, useEffectEvent, useRef, useId } from "react";
import { Plus, Trash2, X, Check } from "lucide-react";
import { offerNet } from "../lib/finance/breakdown";
import { calcHours, shiftEarnings } from "../lib/finance/shifts";
import { getDistance, estimateTravelCost, attachAutocomplete } from "../utils/mapsUtils";
import { COLORS, FONTS, formatMoney } from "../theme";
import { useModalBehaviour } from "./ui";

const fieldLabelStyle = {
  fontFamily: FONTS.body,
  fontSize: 10,
  fontWeight: 600,
  letterSpacing: 1,
  textTransform: "uppercase",
  color: COLORS.label,
  display: "block",
  marginBottom: "var(--zc-space-1)",
};

const inputStyle = {
  width: "100%",
  padding: "var(--zc-space-3) var(--zc-space-3)",
  boxSizing: "border-box",
  border: `1px solid ${COLORS.border}`,
  borderRadius: "var(--zc-radius-md)",
  background: COLORS.card,
  fontFamily: FONTS.body,
  fontSize: 15,
  fontWeight: 600,
  color: COLORS.ink,
};

const MODES = [
  { id: "driving", label: "Drive" },
  { id: "transit", label: "Bus / train" },
  { id: "walking", label: "Walk" },
];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function newCandidate() {
  return { id: uid(), name: "", start: "09:00", end: "17:00", rate: "", travelCost: "0", workAddress: "", travelMode: "driving", distanceKm: null, estBusy: false, estMsg: "", estErr: "" };
}

// Address field that wires up Google autocomplete on mount.
function AddressInput({ value, onChange, onSelect, ariaLabel }) {
  const ref = useRef(null);
  // Autocomplete is attached once; the latest onSelect is used when a place is picked.
  const handleSelect = useEffectEvent((place) => onSelect(place));
  useEffect(() => {
    attachAutocomplete(ref.current, (place) => handleSelect(place));
  }, []);
  return (
    <input
      ref={ref}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Where is the shift?"
      style={{ ...inputStyle, fontWeight: 500 }}
    />
  );
}

export default function ShiftComparison({ profile, baselineEarnings, onClose }) {
  const [candidates, setCandidates] = useState([newCandidate(), newCandidate()]);
  const homeAddress = profile?.home_address || "";

  const region = profile?.tax_region && profile.tax_region !== "skip" ? profile.tax_region : "rest_of_uk";
  const taxOpts = { taxCode: profile?.settings?.taxCode, employment: profile?.settings?.employment, studentLoan: profile?.settings?.studentLoan, pensionPct: profile?.settings?.pensionPct };
  const baseIncome = (baselineEarnings || 0) + (profile?.other_income || 0);

  const update = (id, patch) =>
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const addCandidate = () => setCandidates((prev) => [...prev, newCandidate()]);
  const removeCandidate = (id) => setCandidates((prev) => prev.filter((c) => c.id !== id));

  const estimate = async (c) => {
    if (!homeAddress) {
      update(c.id, { estErr: "Add your home address in Settings first.", estMsg: "" });
      return;
    }
    if (!c.workAddress.trim()) {
      update(c.id, { estErr: "Type the workplace address first.", estMsg: "" });
      return;
    }
    update(c.id, { estBusy: true, estErr: "", estMsg: "" });
    try {
      const res = await getDistance(homeAddress, c.workAddress.trim(), c.travelMode);
      const cost = estimateTravelCost(res.distanceKm, c.travelMode, res.fare);
      update(c.id, {
        estBusy: false,
        distanceKm: res.distanceKm,
        travelCost: cost != null ? String(cost) : c.travelCost,
        estMsg: cost != null
          ? `${res.distanceKm} km each way, about ${res.durationText}.`
          : `${res.distanceKm} km each way. Type your usual return fare in Travel £.`,
      });
    } catch (err) {
      update(c.id, { estBusy: false, estErr: err.message || "Couldn't look that up." });
    }
  };

  const results = candidates.map((c, i) => {
    const hours = calcHours(c.start, c.end);
    const rate = parseFloat(c.rate) || 0;
    const travelCost = parseFloat(c.travelCost) || 0;
    const gross = shiftEarnings(hours, rate);
    const { deduction, net, netPerHour } = offerNet({ gross, hours, travelCost, baseIncome, region, taxOpts });
    return { ...c, index: i, hours, rate, travelCost, gross, deduction, net, netPerHour };
  });

  const valid = results.filter((r) => r.hours > 0 && r.rate > 0);
  const sorted = [...valid].sort((a, b) => b.netPerHour - a.netPerHour);
  const best = sorted[0];
  const second = sorted[1];
  const label = (c, i) => (c.name && c.name.trim() ? c.name.trim() : `Offer ${i + 1}`);
  // ZC 133: Escape closes, focus stays inside, returns on close.
  const panelRef = useRef(null);
  const titleId = useId();
  useModalBehaviour(panelRef, { onClose });

  return (
    <div style={overlayStyle}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={{ background: COLORS.bg, borderRadius: "var(--zc-radius-sheet)", maxWidth: "var(--zc-content-narrow)", width: "100%", padding: "var(--zc-space-8)", boxShadow: "var(--zc-shadow-float)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--zc-space-2)" }}>
          <h2 id={titleId} className="zc-h2">Compare shifts</h2>
          <button onClick={onClose} aria-label="Close" data-dialog-close style={{ width: 44, height: 44, borderRadius: "var(--zc-radius-sm)", border: `1px solid ${COLORS.border}`, background: COLORS.card, display: "grid", placeItems: "center", color: COLORS.inkSoft, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <p style={{ fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkSoft, margin: "0 0 var(--zc-space-5)", lineHeight: 1.55 }}>
          Enter two offers with their addresses. We work out the distance from home and show which one actually pays more per hour once tax and travel are taken off.
        </p>

        {candidates.map((c, i) => {
          const r = results.find((res) => res.id === c.id);
          const isBest = best && c.id === best.id && sorted.length > 1;
          const showResults = r && r.hours > 0 && r.rate > 0;
          return (
            <div
              key={c.id}
              style={{
                position: "relative",
                background: COLORS.card,
                border: `1.5px solid ${isBest ? COLORS.brand : COLORS.border}`,
                borderRadius: "var(--zc-radius-card)",
                padding: "var(--zc-space-4) var(--zc-space-4)",
                marginBottom: "var(--zc-space-3)",
                boxShadow: isBest ? "0 12px 26px -14px rgba(10,123,87,.4)" : "0 1px 2px rgba(11,61,46,.04)",
              }}
            >
              {isBest && (
                <span style={{ position: "absolute", top: -10, left: 16, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", padding: "var(--zc-space-1) var(--zc-space-3)", borderRadius: "var(--zc-radius-xs)", background: "var(--zc-color-accent)", color: "var(--zc-color-on-accent)" }}>Better deal</span>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-2)", marginBottom: "var(--zc-space-3)" }}>
                <input
                  aria-label={`Offer ${i + 1} name`}
                  value={c.name}
                  onChange={(e) => update(c.id, { name: e.target.value })}
                  placeholder={`Offer ${i + 1}`}
                  style={{ ...inputStyle, border: "none", minHeight: 44, padding: "2px 0", fontFamily: FONTS.display, fontSize: 16, fontWeight: 700, borderRadius: 0 }}
                />
                {candidates.length > 1 && (
                  <button onClick={() => removeCandidate(c.id)} aria-label={`Remove ${label(c, i)}`} style={{ border: "none", background: "none", width: 44, height: 44, margin: "0 calc(-1 * var(--zc-space-2)) 0 0", color: COLORS.label, cursor: "pointer", display: "grid", placeItems: "center", flexShrink: 0 }}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--zc-space-3)" }}>
                <Field label="Start"><input aria-label={`Offer ${i + 1} start`} type="time" value={c.start} onChange={(e) => update(c.id, { start: e.target.value })} style={inputStyle} /></Field>
                <Field label="End"><input aria-label={`Offer ${i + 1} end`} type="time" value={c.end} onChange={(e) => update(c.id, { end: e.target.value })} style={inputStyle} /></Field>
                <Field label="Rate £/hr"><input aria-label={`Offer ${i + 1} rate`} type="number" step="0.01" placeholder="12.50" value={c.rate} onChange={(e) => update(c.id, { rate: e.target.value })} style={inputStyle} /></Field>
                <Field label="Travel £"><input aria-label={`Offer ${i + 1} travel cost`} type="number" step="0.01" placeholder="0" value={c.travelCost} onChange={(e) => update(c.id, { travelCost: e.target.value })} style={inputStyle} /></Field>
              </div>

              {/* Address + estimate */}
              <div style={{ marginTop: "var(--zc-space-3)" }}>
                <label style={fieldLabelStyle}>Workplace address</label>
                <div style={{ display: "flex", gap: "var(--zc-space-2)" }}>
                  <div style={{ flex: 1 }}>
                    <AddressInput
                      ariaLabel={`Offer ${i + 1} workplace address`}
                      value={c.workAddress}
                      onChange={(v) => update(c.id, { workAddress: v })}
                      onSelect={(addr) => update(c.id, { workAddress: addr })}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => estimate(c)}
                    disabled={c.estBusy}
                    style={{ flex: "0 0 auto", padding: "0 var(--zc-space-4)", borderRadius: "var(--zc-radius-md)", border: `1px solid ${COLORS.brand}`, background: COLORS.tint, color: COLORS.brand, fontFamily: FONTS.body, fontWeight: 600, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    {c.estBusy ? "…" : "Estimate"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: "var(--zc-space-1)", marginTop: "var(--zc-space-2)" }}>
                  {MODES.map((m) => {
                    const on = c.travelMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => update(c.id, { travelMode: m.id })}
                        style={{ flex: 1, minHeight: 44, padding: "var(--zc-space-2) 0", borderRadius: "var(--zc-radius-sm)", border: on ? "1px solid transparent" : `1px solid ${COLORS.border}`, background: on ? COLORS.deep : COLORS.card, color: on ? "#fff" : COLORS.inkSoft, fontSize: 11.5, fontWeight: 600, fontFamily: FONTS.body, cursor: "pointer" }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                {c.estMsg && <p style={{ fontSize: 11.5, color: COLORS.brand, margin: "var(--zc-space-2) 0 0", background: COLORS.tint, borderRadius: "var(--zc-radius-sm)", padding: "var(--zc-space-2) var(--zc-space-3)", lineHeight: 1.4 }}>{c.estMsg}</p>}
                {c.estErr && <p role="alert" style={{ fontSize: 11.5, color: COLORS.danger, margin: "var(--zc-space-2) 0 0", lineHeight: 1.4 }}>{c.estErr}</p>}
              </div>

              {showResults && (
                <>
                  <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "var(--zc-space-4)", paddingTop: "var(--zc-space-4)", borderTop: `1px dashed ${COLORS.line}` }}>
                    <span style={{ fontSize: 12, color: COLORS.inkSoft }}>
                      {r.hours.toFixed(1)}h{c.distanceKm ? ` · ${c.distanceKm} km each way` : ""}
                    </span>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontFamily: FONTS.display, fontSize: 12, color: COLORS.label, textDecoration: "line-through" }}>{formatMoney(r.rate)}/h</div>
                      <div style={{ fontFamily: FONTS.display, fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1, color: COLORS.ink }}>{formatMoney(r.netPerHour)}</div>
                      <div style={{ fontSize: 10, color: COLORS.inkSoft, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>real / hr</div>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "var(--zc-space-1)", marginTop: "var(--zc-space-3)" }}>
                    <MiniStat label="Gross" value={formatMoney(r.gross)} />
                    <MiniStat label="Tax+NI" value={`−${formatMoney(r.deduction)}`} red />
                    <MiniStat label="Travel" value={`−${formatMoney(r.travelCost)}`} red />
                    <MiniStat label="Net" value={formatMoney(r.net)} green />
                  </div>
                </>
              )}
            </div>
          );
        })}

        {best && second && (
          <div style={{ background: "linear-gradient(135deg,#0A7B57,#0B3D2E)", borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-5) var(--zc-space-5)", color: "#fff", display: "flex", alignItems: "center", gap: "var(--zc-space-3)", marginTop: "var(--zc-space-1)" }}>
            <span style={{ width: 42, height: 42, flex: "0 0 42px", borderRadius: "50%", background: "rgba(255,255,255,.16)", display: "grid", placeItems: "center" }}>
              <Check size={22} strokeWidth={2.5} />
            </span>
            <div>
              <b style={{ fontFamily: FONTS.display, fontSize: 15, fontWeight: 700, display: "block" }}>
                {label(best, best.index)} wins by {formatMoney(Math.max(0, best.netPerHour - second.netPerHour))}/hr
              </b>
              <span style={{ fontSize: 12, color: "#BFE0D3", display: "block", marginTop: 2, lineHeight: 1.4 }}>
                After tax and the travel to get there, it leaves more in your pocket every hour.
              </span>
            </div>
          </div>
        )}

        <button onClick={addCandidate} style={addBtn}>
          <Plus size={15} /> Add another offer
        </button>

        <p style={{ fontFamily: FONTS.body, fontSize: 11.5, color: COLORS.label, marginTop: "var(--zc-space-3)", lineHeight: 1.5 }}>
          Distance and tax are estimates. Real figures depend on the route and your total year's income.
        </p>
      </div>
    </div>
  );
}

const overlayStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(11,33,25,0.55)",
  zIndex: 50,
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  overflowY: "auto",
  padding: "var(--zc-space-8) var(--zc-space-4)",
  fontFamily: FONTS.body,
};

const addBtn = {
  width: "100%",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "var(--zc-space-2)",
  padding: "var(--zc-space-4)",
  background: "none",
  border: `1.5px dashed ${COLORS.border}`,
  borderRadius: "var(--zc-radius-control)",
  color: COLORS.brand,
  fontFamily: FONTS.body,
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  marginTop: "var(--zc-space-3)",
};

function Field({ label, children }) {
  return (
    <div>
      <label style={fieldLabelStyle}>{label}</label>
      {children}
    </div>
  );
}

function MiniStat({ label, value, red, green }) {
  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ fontFamily: FONTS.body, fontSize: 9, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", color: COLORS.label, margin: "0 0 3px" }}>{label}</p>
      <p style={{ fontFamily: FONTS.display, fontSize: 13, fontWeight: 600, color: red ? COLORS.danger : green ? COLORS.brand : COLORS.ink, margin: 0, whiteSpace: "nowrap" }}>{value}</p>
    </div>
  );
}
