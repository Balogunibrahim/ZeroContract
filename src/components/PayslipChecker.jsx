import { useState, useMemo, useRef } from "react";
import { X, Check, AlertTriangle, Copy, Upload, Loader } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { readFunctionError } from "../lib/functionErrors";
import { shiftsForPeriod, comparePayslip, paydaysFor, defaultPayPeriod, describePeriod } from "../lib/finance/payslip";
import { todayISO } from "../lib/finance/dates";
import { COLORS, FONTS, formatMoney, formatRate } from "../theme";

export default function PayslipChecker({ shifts, employers, profile, onClose }) {
  const names = (employers || []).map((e) => e.name);
  const [employer, setEmployer] = useState(names[0] || "");
  // The pay period this payslip covers: a recorded payday, or exact dates.
  const [period, setPeriod] = useState(() => defaultPayPeriod(shifts, names[0] || "", todayISO()));
  const paydays = useMemo(() => paydaysFor(shifts, employer), [shifts, employer]);
  const changeEmployer = (name) => {
    setEmployer(name);
    setPeriod(defaultPayPeriod(shifts, name, todayISO()));
  };
  const [gross, setGross] = useState("");
  const [hoursPaid, setHoursPaid] = useState("");
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const fileRef = useRef(null);

  const handleUpload = async (file) => {
    if (!file) return;
    setUploadMsg("");
    setUploading(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1] || "");
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const { data, error } = await supabase.functions.invoke("parse-payslip", { body: { pdf: base64 } });
      if (error) {
        // Zero+ is enforced on the server; show its message (e.g. 403 / 413).
        const { body } = await readFunctionError(error);
        if (body?.message) { setUploadMsg(body.message); setUploading(false); return; }
        throw error;
      }
      if (data?.error) { setUploadMsg(data.message || "Couldn't read that payslip."); setUploading(false); return; }
      const f = data?.fields || {};
      if (f.grossPay != null) setGross(String(f.grossPay));
      if (f.hoursPaid != null) setHoursPaid(String(f.hoursPaid));
      if (f.employer) {
        const match = names.find((n) => n.toLowerCase() === String(f.employer).toLowerCase() || n.toLowerCase().includes(String(f.employer).toLowerCase()) || String(f.employer).toLowerCase().includes(n.toLowerCase()));
        if (match) changeEmployer(match);
      }
      setUploadMsg("Filled in from your payslip — check the figures below.");
    } catch (e) {
      setUploadMsg("Couldn't read that file. You can enter the figures by hand instead.");
    }
    setUploading(false);
  };

  const periodLabel = describePeriod(period);

  const matched = useMemo(() => shiftsForPeriod(shifts, { employer, period }), [shifts, employer, period]);
  const { expectedGross, expectedHours, paid, hasGross, diff, hoursDiff, kind } = comparePayslip(matched, { gross, hoursPaid });

  let verdict = null;
  if (kind === "ok") verdict = { kind, title: "Looks right", detail: "Your payslip matches what you logged." };
  else if (kind === "under") verdict = { kind, title: `Underpaid by ${formatMoney(-diff)}`, detail: "Your payslip is less than the shifts you logged for this period." };
  else if (kind === "over") verdict = { kind, title: `${formatMoney(diff)} more than expected`, detail: "You were paid more than your logged shifts — could be holiday pay, a bonus, or a shift you didn't log." };

  const draft = () => {
    const rateHint = matched[0] ? ` at ${formatRate(matched[0].rate)}/h` : "";
    return `Hi,\n\nI've checked ${period.type === "payday" ? periodLabel : `my pay for ${periodLabel}`} and it looks about ${formatMoney(-diff)} short. I worked ${matched.length} shift${matched.length === 1 ? "" : "s"} totalling ${expectedHours.toFixed(1)} hours${rateHint}, which I make ${formatMoney(expectedGross)} gross, but I was paid ${formatMoney(paid)}.\n\nCould you take a look and let me know? Thanks,\n${profile?.first_name || ""}`.trim();
  };

  const copyDraft = async () => {
    try { await navigator.clipboard.writeText(draft()); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch (e) { /* ignore */ }
  };

  const noEmployers = names.length === 0;

  return (
    <div style={overlay} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: COLORS.bg, borderRadius: 24, maxWidth: 460, width: "100%", padding: "1.5rem", boxShadow: "0 30px 60px -22px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <p style={{ fontFamily: FONTS.display, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", color: COLORS.ink, margin: 0 }}>Check a payslip</p>
          <button onClick={onClose} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 11, border: `1px solid ${COLORS.border}`, background: "#fff", display: "grid", placeItems: "center", color: COLORS.inkSoft, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <p style={{ fontSize: 13, color: COLORS.inkSoft, margin: "0 0 18px", lineHeight: 1.5 }}>Enter what your payslip says and I'll check it against the shifts you logged.</p>

        {noEmployers ? (
          <div style={{ ...card, padding: "16px 18px" }}>
            <p style={{ fontSize: 14, color: COLORS.inkSoft, margin: 0, lineHeight: 1.5 }}>Add an employer to your shifts first, then I can check a payslip against them.</p>
          </div>
        ) : (
          <>
            <input ref={fileRef} type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e) => handleUpload(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => fileRef.current && fileRef.current.click()}
              disabled={uploading}
              style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 13, borderRadius: 14, border: `1px solid ${COLORS.brand}`, background: COLORS.tint, color: COLORS.brand, fontFamily: FONTS.body, fontWeight: 600, fontSize: 14, cursor: "pointer", marginBottom: 10 }}
            >
              {uploading ? <Loader size={17} className="zc-spin-i" /> : <Upload size={17} />}
              {uploading ? "Reading your payslip…" : "Upload payslip PDF"}
            </button>
            {uploadMsg && <p style={{ fontSize: 12, color: COLORS.inkSoft, margin: "0 0 14px", lineHeight: 1.4 }}>{uploadMsg}</p>}

            <label style={flabel}>Employer</label>
            <select aria-label="Employer" value={employer} onChange={(e) => changeEmployer(e.target.value)} style={{ ...input, appearance: "none", cursor: "pointer", marginBottom: 14 }}>
              {names.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>

            <label style={flabel} htmlFor="zc-pay-period">Pay period</label>
            <select
              id="zc-pay-period"
              value={period.type === "payday" ? `payday:${period.payday}` : "range"}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "range") setPeriod(defaultPayPeriod([], employer, todayISO()));
                else setPeriod({ type: "payday", payday: v.slice("payday:".length) });
              }}
              style={{ ...input, appearance: "none", cursor: "pointer", marginBottom: 14 }}
            >
              {paydays.map((d) => (
                <option key={d} value={`payday:${d}`}>
                  Paid {new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                </option>
              ))}
              <option value="range">Choose the dates the payslip covers</option>
            </select>
            {period.type === "range" && (
              <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
                <div style={{ flex: 1 }}>
                  <label style={flabel} htmlFor="zc-period-start">From</label>
                  <input id="zc-period-start" type="date" value={period.start || ""} onChange={(e) => setPeriod({ ...period, start: e.target.value })} style={input} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={flabel} htmlFor="zc-period-end">To</label>
                  <input id="zc-period-end" type="date" value={period.end || ""} onChange={(e) => setPeriod({ ...period, end: e.target.value })} style={input} />
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <label style={flabel}>Payslip gross pay (£)</label>
                <input type="number" step="0.01" inputMode="decimal" placeholder="0.00" value={gross} onChange={(e) => setGross(e.target.value)} style={input} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={flabel}>Hours paid (optional)</label>
                <input type="number" step="0.25" inputMode="decimal" placeholder={expectedHours ? expectedHours.toFixed(1) : "0"} value={hoursPaid} onChange={(e) => setHoursPaid(e.target.value)} style={input} />
              </div>
            </div>

            {/* Expected summary */}
            <div style={{ ...card, padding: "13px 16px", marginBottom: 14 }}>
              <Row label={`${matched.length} shift${matched.length === 1 ? "" : "s"} logged`} value={`${expectedHours.toFixed(1)}h`} />
              <Row label="Expected gross" value={formatMoney(expectedGross)} strong />
            </div>

            {verdict && (
              <div style={{ borderRadius: 16, padding: "16px 16px", marginBottom: 14, background: verdict.kind === "under" ? "#FBEAE6" : verdict.kind === "over" ? COLORS.goldTint : COLORS.tint, border: `1px solid ${verdict.kind === "under" ? "#F1C4B8" : verdict.kind === "over" ? "#EFDCAF" : "#CBE6D8"}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 34, height: 34, borderRadius: "50%", flex: "0 0 34px", display: "grid", placeItems: "center", background: verdict.kind === "under" ? COLORS.danger : verdict.kind === "over" ? COLORS.gold : COLORS.brand, color: "#fff" }}>
                    {verdict.kind === "ok" ? <Check size={18} strokeWidth={2.6} /> : <AlertTriangle size={17} strokeWidth={2.4} />}
                  </span>
                  <div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 16, fontWeight: 700, color: COLORS.ink }}>{verdict.title}</div>
                    <div style={{ fontSize: 12.5, color: COLORS.inkSoft, marginTop: 1, lineHeight: 1.4 }}>{verdict.detail}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 18, marginTop: 12 }}>
                  <Mini label="Expected" value={formatMoney(expectedGross)} />
                  <Mini label="Paid" value={formatMoney(paid)} />
                  {hoursDiff != null && <Mini label="Hours diff" value={`${hoursDiff > 0 ? "+" : ""}${hoursDiff.toFixed(1)}h`} />}
                </div>

                {verdict.kind === "under" && (
                  <button onClick={copyDraft} style={{ width: "100%", marginTop: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 12, borderRadius: 12, border: "none", background: COLORS.deep, color: "#fff", fontFamily: FONTS.body, fontWeight: 600, fontSize: 13.5, cursor: "pointer" }}>
                    <Copy size={16} /> {copied ? "Copied message" : "Copy a message to your employer"}
                  </button>
                )}
              </div>
            )}

            {!verdict && hasGross && matched.length === 0 && (
              <p style={{ fontSize: 13, color: COLORS.inkSoft, lineHeight: 1.5, margin: "0 0 6px" }}>No {employer} shifts match {periodLabel}, so there's nothing to compare against.</p>
            )}

            <p style={{ fontSize: 11, color: COLORS.label, marginTop: 8, lineHeight: 1.5 }}>Compares gross pay against your logged shifts. Estimate only — check with your employer for the final word.</p>
          </>
        )}
      </div>
    </div>
  );
}

const overlay = { position: "fixed", inset: 0, background: "rgba(11,33,25,0.55)", zIndex: 65, display: "flex", justifyContent: "center", alignItems: "flex-start", overflowY: "auto", padding: "2rem 1rem", fontFamily: FONTS.body };
const card = { background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 16 };
const flabel = { fontFamily: FONTS.body, fontSize: 10, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: COLORS.label, display: "block", marginBottom: 6 };
const input = { width: "100%", padding: "11px 13px", boxSizing: "border-box", border: `1px solid ${COLORS.border}`, borderRadius: 12, background: "#fff", fontFamily: FONTS.body, fontSize: 15, color: COLORS.ink, outline: "none" };

function Row({ label, value, strong }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "3px 0" }}>
      <span style={{ fontSize: 13, color: COLORS.inkSoft }}>{label}</span>
      <span style={{ fontFamily: FONTS.display, fontSize: strong ? 16 : 13.5, fontWeight: 700, color: COLORS.ink }}>{value}</span>
    </div>
  );
}
function Mini({ label, value }) {
  return (
    <div>
      <div style={{ fontFamily: FONTS.display, fontSize: 15, fontWeight: 700, color: COLORS.ink }}>{value}</div>
      <div style={{ fontSize: 10.5, color: COLORS.label, textTransform: "uppercase", letterSpacing: 0.4, fontWeight: 600, marginTop: 1 }}>{label}</div>
    </div>
  );
}
