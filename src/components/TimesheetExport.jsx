import { useState, useMemo, useRef, useId } from "react";
import { totalsFor } from "../lib/finance/work";
import { X, Printer, Download } from "lucide-react";
import { COLORS, FONTS, formatMoney } from "../theme";
import { useModalBehaviour } from "./ui";
import { todayISO } from "../lib/finance/dates";
import { shiftsForExport, timesheetCSV, timesheetFileName } from "../lib/finance/timesheet";
import { timesheetHTML, printHTML, downloadText } from "../lib/timesheetDocument";

// Employer and period export (ZC 175: the filtering, PDF and CSV now come
// from lib/finance/timesheet.js and lib/timesheetDocument.js, shared with the
// single shift timesheet; the choices on screen are unchanged).
const monthLabel = (today, offset) => {
  const [y, m] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};

export default function TimesheetExport({ shifts, employers, profile, onClose }) {
  const names = (employers || []).map((e) => e.name);
  const [employer, setEmployer] = useState(names[0] || "");
  const [period, setPeriod] = useState("all");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [exportErr, setExportErr] = useState(""); // ZC 132
  const today = todayISO();

  const workerName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || "Worker";

  const periodLabel = period === "thisMonth" ? monthLabel(today, 0) : period === "lastMonth" ? monthLabel(today, -1) : "All shifts";

  const rows = useMemo(() => shiftsForExport(shifts, { employer, period, unpaidOnly, today }), [shifts, employer, period, unpaidOnly, today]);

  const { hours: totalHours, gross: totalAmount } = totalsFor(rows);

  const printPDF = () => {
    setExportErr("");
    printHTML(
      timesheetHTML({ shifts: rows, today, workerName, employer, periodLabel: `${periodLabel}${unpaidOnly ? " · unpaid only" : ""}` }),
      () => setExportErr("Couldn't open the print dialog. Try again, or save a CSV instead."),
    );
  };

  const downloadCSV = () => downloadText(timesheetCSV(rows, today), timesheetFileName({ employer, ext: "csv" }));

  const noEmployers = names.length === 0;
  // ZC 133: Escape closes, focus stays inside, returns on close.
  const panelRef = useRef(null);
  const titleId = useId();
  useModalBehaviour(panelRef, { onClose });

  return (
    <div style={overlay} onClick={onClose}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()} style={{ background: COLORS.bg, borderRadius: 24, maxWidth: 460, width: "100%", padding: "1.5rem", boxShadow: "0 30px 60px -22px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <h2 id={titleId} className="zc-h2">Export timesheet</h2>
          <button onClick={onClose} aria-label="Close" data-dialog-close style={{ width: 44, height: 44, borderRadius: 11, border: `1px solid ${COLORS.border}`, background: COLORS.card, display: "grid", placeItems: "center", color: COLORS.inkSoft, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <p style={{ fontSize: 13, color: COLORS.inkSoft, margin: "0 0 18px", lineHeight: 1.5 }}>Pick an employer and period, then save a PDF or CSV to claim your pay.</p>

        {(shifts || []).length === 0 ? (
          <div style={{ ...card, padding: "16px 18px" }}>
            <p style={{ fontSize: 14, color: COLORS.inkSoft, margin: 0, lineHeight: 1.5 }}>No shifts to export yet. Log the shifts you work, then come back here to save a timesheet for your employer.</p>
          </div>
        ) : noEmployers ? (
          <div style={{ ...card, padding: "16px 18px" }}>
            <p style={{ fontSize: 14, color: COLORS.inkSoft, margin: 0, lineHeight: 1.5 }}>Add an employer to a shift first, then you can export a timesheet for them.</p>
          </div>
        ) : (
          <>
            <label style={flabel}>Employer</label>
            <select aria-label="Employer" value={employer} onChange={(e) => setEmployer(e.target.value)} style={{ ...input, minHeight: 44, appearance: "none", cursor: "pointer", marginBottom: 14 }}>
              {names.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>

            <label style={flabel}>Period</label>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {[["all", "All time"], ["thisMonth", "This month"], ["lastMonth", "Last month"]].map(([id, lbl]) => (
                <button key={id} onClick={() => setPeriod(id)} aria-pressed={period === id} style={{ flex: 1, minHeight: 44, padding: "9px 0", borderRadius: 12, border: `1px solid ${period === id ? COLORS.brand : COLORS.border}`, background: period === id ? COLORS.tint : COLORS.card, color: period === id ? "var(--zc-color-accent-text)" : COLORS.inkSoft, fontSize: 12.5, fontWeight: 600, fontFamily: FONTS.body, cursor: "pointer" }}>{lbl}</button>
              ))}
            </div>

            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 13, padding: "12px 15px", marginBottom: 16, cursor: "pointer" }}>
              <span style={{ fontSize: 14, color: COLORS.ink }}>Unpaid shifts only</span>
              <input type="checkbox" checked={unpaidOnly} onChange={(e) => setUnpaidOnly(e.target.checked)} style={{ accentColor: COLORS.brand, width: 18, height: 18 }} />
            </label>

            {/* Summary */}
            <div style={{ ...card, display: "flex", justifyContent: "space-around", textAlign: "center", padding: "14px 12px", marginBottom: 18 }}>
              <Summary label={`shift${rows.length === 1 ? "" : "s"}`} value={String(rows.length)} />
              <Summary label="hours" value={totalHours.toFixed(1)} />
              <Summary label="total" value={formatMoney(totalAmount)} accent />
            </div>

            {rows.length === 0 && (
              <p role="status" style={{ fontSize: 13, color: COLORS.inkSoft, margin: "-6px 0 14px", lineHeight: 1.5 }}>No shifts match. Try another period or employer, or turn off Unpaid shifts only.</p>
            )}
            {exportErr && <p role="alert" style={{ fontSize: 13, color: COLORS.danger, margin: "-6px 0 14px", lineHeight: 1.5 }}>{exportErr}</p>}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={printPDF} disabled={rows.length === 0} style={{ ...primaryBtn, opacity: rows.length === 0 ? 0.5 : 1 }}>
                <Printer size={17} /> Save as PDF
              </button>
              <button onClick={downloadCSV} disabled={rows.length === 0} style={{ ...secondaryBtn, opacity: rows.length === 0 ? 0.5 : 1 }}>
                <Download size={17} /> CSV
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const overlay = { position: "fixed", inset: 0, background: "rgba(11,33,25,0.55)", zIndex: 65, display: "flex", justifyContent: "center", alignItems: "flex-start", overflowY: "auto", padding: "2rem 1rem", fontFamily: FONTS.body };
const card = { background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 16 };
const flabel = { fontFamily: FONTS.body, fontSize: 10, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: COLORS.label, display: "block", marginBottom: 6 };
const input = { width: "100%", padding: "11px 13px", boxSizing: "border-box", border: `1px solid ${COLORS.border}`, borderRadius: 12, background: COLORS.card, fontFamily: FONTS.body, fontSize: 15, color: COLORS.ink };
const primaryBtn = { flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 13, borderRadius: 14, border: "none", cursor: "pointer", background: "linear-gradient(135deg,#0A7B57,#0B3D2E)", color: "#fff", fontFamily: FONTS.body, fontWeight: 600, fontSize: 14, boxShadow: "0 12px 24px -12px rgba(10,123,87,.55)" };
const secondaryBtn = { flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "13px 18px", borderRadius: 14, border: `1px solid ${COLORS.border}`, background: COLORS.card, color: COLORS.ink, fontFamily: FONTS.body, fontWeight: 600, fontSize: 14, cursor: "pointer" };

function Summary({ label, value, accent }) {
  return (
    <div>
      <p style={{ fontFamily: FONTS.display, fontSize: 18, fontWeight: 700, color: accent ? COLORS.brand : COLORS.ink, margin: 0 }}>{value}</p>
      <p style={{ fontSize: 11, color: COLORS.label, margin: "3px 0 0", textTransform: "uppercase", letterSpacing: 0.4, fontWeight: 600 }}>{label}</p>
    </div>
  );
}
