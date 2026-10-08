// Printable timesheet documents (ZC 180): the HTML that becomes the PDF
// through the browser's "Save as PDF". Figures come from
// lib/finance/timesheet.js; this file only lays them out.
//   one shift     → "SHIFT TIMESHEET" with every recorded detail
//   several       → "TIMESHEET" table with totals (as before, plus actual
//                   times and breaks when any shift has them)
import { shiftTimesheet } from "./finance/timesheet";
import { totalsFor } from "./finance/work";
import { formatAmount, formatHours } from "./format";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const utc = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
/** "Saturday 3 October 2026" (UTC, so the date never moves). */
const part = (iso, opts) => utc(iso).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
// Built from parts so every browser gives the same "Saturday 3 October 2026" (some add a comma).
export const fullDate = (iso) => `${part(iso, { weekday: "long" })} ${part(iso, { day: "numeric" })} ${part(iso, { month: "long" })} ${part(iso, { year: "numeric" })}`;
const shortDate = (iso) => `${part(iso, { weekday: "short" })} ${part(iso, { day: "numeric" })} ${part(iso, { month: "short" })} ${part(iso, { year: "numeric" })}`;
const span = (a, b) => (a && b ? `${a} to ${b}` : "Not set");

const STYLE = `*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#18201D;margin:0;padding:32px}
.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #175447;padding-bottom:16px;margin-bottom:20px}
.brand{font-size:20px;font-weight:700;color:#09261F}.brand span{color:#175447}
.kicker{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#8A6516;font-weight:700;margin-top:8px}
h1{font-size:22px;margin:2px 0 0}.meta{font-size:13px;color:#5E6B63;line-height:1.7;margin-bottom:18px}.meta b{color:#18201D}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#5E6B63;font-size:11px;text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid #E5EAE6;padding:8px 6px}
td{padding:9px 6px;border-bottom:1px solid #EEF2EF;vertical-align:top}.num{text-align:right}
tfoot td{font-weight:700;border-top:2px solid #18201D;border-bottom:none;padding-top:12px}
.facts td:first-child{color:#5E6B63;width:42%}.total{color:#175447;font-size:16px;font-weight:700}
.note{margin-top:22px;font-size:11.5px;color:#93A099;line-height:1.5}@media print{body{padding:0}}`;

function header(title, generatedOn) {
  return `<div class="head"><div><div class="brand">Zero<span>Contract</span></div><div class="kicker">${esc(title)}</div></div>
  <div style="text-align:right;font-size:12px;color:#5E6B63">Generated ${esc(generatedOn)}</div></div>`;
}

/**
 * @param {object} args
 * @param {Array}  args.shifts       enriched shifts to include (already filtered)
 * @param {string} args.today        ISO date
 * @param {string} [args.workerName]
 * @param {string} [args.employer]   for the group header
 * @param {string} [args.periodLabel]
 * @param {boolean} [args.single]    a single shift timesheet
 */
export function timesheetHTML({ shifts, today, workerName, employer, periodLabel, single = false, generatedOn = fullDate(today) }) {
  if (single && shifts.length === 1) {
    const t = shiftTimesheet(shifts[0], today);
    const rows = [
      ["Employer", t.employer || "Not set"],
      ["Date", fullDate(t.date)],
      ["Scheduled", `${span(t.scheduled.start, t.scheduled.end)}${t.scheduled.overnight ? " (ends next day)" : ""}`],
      ["Scheduled hours", formatHours(t.scheduled.hours)],
      t.actual && ["Actual", `${span(t.actual.start, t.actual.end)}${t.actual.overnight ? " (ends next day)" : ""}`],
      t.actual && ["Actual hours", formatHours(t.actual.hours)],
      t.breakMinutes && ["Break", formatHours(t.breakMinutes / 60)],
      ["Worked hours", formatHours(t.workedHours)],
      ["Hourly rate", `${formatAmount(t.rate)}/h`],
      ["Gross earnings", formatAmount(t.gross)],
      t.travel && ["Travel cost", formatAmount(t.travel)],
      t.realHourlyRate !== null && ["Real hourly rate (after travel)", `${formatAmount(t.realHourlyRate)}/h`],
      ["Payment status", t.status],
      t.notes && ["Notes", t.notes],
    ].filter(Boolean);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Shift timesheet ${esc(t.employer || "")} ${esc(t.date)}</title><style>${STYLE}</style></head><body>
    ${header("Shift timesheet", generatedOn)}
    <h1>${esc(t.employer || "Shift")}</h1>
    <div class="meta">${workerName ? `<div><b>Worker:</b> ${esc(workerName)}</div>` : ""}<div><b>Shift:</b> ${esc(fullDate(t.date))}</div></div>
    <table class="facts"><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td${k === "Gross earnings" ? ' class="total"' : ""}>${esc(v)}</td></tr>`).join("")}</tbody></table>
    <p class="note">One shift. Amounts are gross (before tax). Generated with Zero Contract.</p></body></html>`;
  }

  const items = shifts.map((s) => shiftTimesheet(s, today));
  const withActual = items.some((t) => t.actual || t.breakMinutes);
  const totals = totalsFor(shifts);
  const head = `<tr><th>Date</th><th>Scheduled</th>${withActual ? "<th>Actual</th><th class=\"num\">Break</th>" : ""}<th class="num">Hours</th><th class="num">Rate</th><th class="num">Status</th><th class="num">Amount</th></tr>`;
  const body = items.map((t) => `<tr><td>${esc(shortDate(t.date))}</td><td>${esc(span(t.scheduled.start, t.scheduled.end))}</td>${withActual ? `<td>${esc(t.actual ? span(t.actual.start, t.actual.end) : "")}</td><td class="num">${t.breakMinutes ? esc(formatHours(t.breakMinutes / 60)) : ""}</td>` : ""}<td class="num">${t.workedHours.toFixed(2)}</td><td class="num">${esc(formatAmount(t.rate))}</td><td class="num">${esc(t.status)}</td><td class="num">${esc(formatAmount(t.gross))}</td></tr>`).join("");
  const cols = withActual ? 8 : 6;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Timesheet ${esc(employer || "")}</title><style>${STYLE}</style></head><body>
    ${header("Timesheet", generatedOn)}
    <h1>${esc(employer || "All employers")}</h1>
    <div class="meta">${workerName ? `<div><b>Worker:</b> ${esc(workerName)}</div>` : ""}<div><b>Period:</b> ${esc(periodLabel || "All shifts")}</div></div>
    <table><thead>${head}</thead>
    <tbody>${body || `<tr><td colspan="${cols}" style="color:#93A099;padding:16px 6px">No shifts match this selection.</td></tr>`}</tbody>
    <tfoot><tr><td colspan="${withActual ? 4 : 2}">Total</td><td class="num">${totals.hours.toFixed(2)}</td><td></td><td></td><td class="num total">${esc(formatAmount(totals.gross))}</td></tr></tfoot></table>
    <p class="note">${shifts.length} shift${shifts.length === 1 ? "" : "s"}. Amounts are gross (before tax). Generated with Zero Contract.</p></body></html>`;
}

/** Print an HTML document through a hidden iframe (the browser offers Save as PDF). Returns false if it couldn't open. */
export function printHTML(html, onError) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  const cleanup = () => { if (document.body.contains(iframe)) document.body.removeChild(iframe); };
  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      win.focus();
      win.onafterprint = () => setTimeout(cleanup, 200);
      win.print();
      setTimeout(cleanup, 60000);
    } catch {
      cleanup();
      onError?.();
    }
  };
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

/** Download text as a file. */
export function downloadText(text, fileName, type = "text/csv;charset=utf-8;") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Share a file with the device share sheet. Resolves "shared" | "unsupported" | "cancelled". */
export async function shareText(text, fileName, type, title) {
  try {
    if (typeof navigator === "undefined" || !navigator.canShare || typeof File === "undefined") return "unsupported";
    const file = new File([text], fileName, { type });
    if (!navigator.canShare({ files: [file] })) return "unsupported";
    await navigator.share({ files: [file], title });
    return "shared";
  } catch {
    return "cancelled";
  }
}

/** Whether this device can share files (to show the Share button only where it works). */
export function canShareFiles() {
  try {
    return typeof navigator !== "undefined" && !!navigator.canShare && typeof File !== "undefined" && navigator.canShare({ files: [new File(["x"], "t.csv", { type: "text/csv" })] });
  } catch {
    return false;
  }
}
