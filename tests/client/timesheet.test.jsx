// @vitest-environment happy-dom
// ZC 175: timesheets for one shift or a group of shifts.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";

const printed = [];
const downloaded = [];
vi.mock("../../src/lib/timesheetDocument.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, printHTML: (html) => printed.push(html), downloadText: (text, name) => downloaded.push({ text, name }), canShareFiles: () => false };
});

const { actualInterval, addDays, paidHours, clockDifference, describeDifference, shiftTimesheet, shiftsForExport, timesheetPeriod, timesheetCSV, csvField, CSV_COLUMNS, timesheetFileName } = await import("../../src/lib/finance/timesheet.js");
const { timesheetHTML } = await import("../../src/lib/timesheetDocument.js");
const { enrichShifts } = await import("../../src/lib/finance/shifts.js");
const { shiftToRow, rowToShift } = await import("../../src/services/shiftService.js");
const { formFromShift } = await import("../../src/lib/shiftDefaults.js");
const { validateShift } = await import("../../src/lib/shiftValidation.js");
const { default: ShiftTimesheet } = await import("../../src/components/work/ShiftTimesheet.jsx");
const { default: TimesheetView } = await import("../../src/components/work/TimesheetView.jsx");
const { default: TimesheetExport } = await import("../../src/components/TimesheetExport.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); printed.length = 0; downloaded.length = 0; });
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });
const click = (el) => act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 0)); });
const button = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name);

const TODAY = "2026-10-08";
// Shifts as saved: hours are the paid hours the service stored (paidHours).
const saved = (o) => {
  const form = { start: "09:00", end: "17:00", rate: 12, paid: false, notes: "", travelCost: 0, ...o };
  return { id: o.id, date: o.date, employer: o.employer, start: form.start, end: form.end, rate: Number(form.rate), paid: !!form.paid, notes: form.notes, travelCost: Number(form.travelCost) || 0, actualStart: o.actualStart || null, actualEnd: o.actualEnd || null, breakMinutes: o.breakMinutes ?? null, hours: paidHours(form) };
};
// The example from the ticket: Ross, Sat 3 Oct, 20:00 to 01:15 at £15.
const ross = saved({ id: "r1", date: "2026-10-03", employer: "Ross", start: "20:00", end: "01:15", rate: 15, notes: "Finished later due to stock check." });
const rossActual = saved({ id: "r2", date: "2026-10-03", employer: "Ross", start: "20:00", end: "01:15", rate: 15, actualStart: "20:07", actualEnd: "01:22", breakMinutes: 30 });
const tescoDay = saved({ id: "t1", date: "2026-10-06", employer: "Tesco", start: "09:00", end: "17:00", rate: 11.5, actualStart: "09:07", actualEnd: "17:32", breakMinutes: 30, travelCost: 6 });
const tescoPaid = saved({ id: "t2", date: "2026-09-20", employer: "Tesco", rate: 11.5, paid: true });
const all = enrichShifts([ross, rossActual, tescoDay, tescoPaid]);
const get = (id) => all.find((s) => s.id === id);

describe("paid hours, breaks and scheduled against actual", () => {
  it("actual hours calculation: actual time less break (09:07 to 17:32, 30m break = 7h 55m, £91.04)", () => {
    expect(paidHours({ date: "2026-10-06", start: "09:00", end: "17:00", actualStart: "09:07", actualEnd: "17:32", breakMinutes: 30 })).toBe(7.92);
    expect(get("t1").earnings).toBe(91.08); // 7.92 x £11.50 from the existing shiftEarnings (hours stored to 2dp)
  });

  it("break calculation: a break comes off scheduled time when no actual times are recorded", () => {
    expect(paidHours({ start: "09:00", end: "17:00", breakMinutes: 30 })).toBe(7.5);
    expect(paidHours({ start: "09:00", end: "17:00", breakMinutes: "" })).toBe(8);
  });

  it("scheduled vs actual comparison: started 7m late, finished 32m late, 25 more minutes on site", () => {
    const t = shiftTimesheet(get("t1"), TODAY);
    expect(t.difference).toEqual({ start: 7, end: 32, hours: 0.42 });
    expect(describeDifference(7, "start")).toBe("Started 7m late");
    expect(describeDifference(32, "end")).toBe("Finished 32m late");
    expect(describeDifference(-5, "start")).toBe("Started 5m early");
    expect(describeDifference(0, "end")).toBe("Finished on time");
    expect(describeDifference(75, "end")).toBe("Finished 1h 15m late");
  });

  it("overnight shifts: 20:00 to 01:15 is 5h 15m, stays on Saturday 3 October, and clock differences wrap midnight", () => {
    expect(paidHours({ start: "20:00", end: "01:15" })).toBe(5.25);
    const t = shiftTimesheet(get("r2"), TODAY);
    expect(t.date).toBe("2026-10-03");
    expect(t.scheduled).toMatchObject({ hours: 5.25, overnight: true });
    expect(t.actual).toMatchObject({ start: "20:07", end: "01:22", hours: 5.25, overnight: true });
    expect(t.workedHours).toBe(4.75); // less the 30m break
    expect(clockDifference("00:00", "23:55")).toBe(-5);
    expect(clockDifference("23:50", "00:10")).toBe(20);
    expect(timesheetHTML({ shifts: [get("r2")], today: TODAY, single: true })).toContain("Saturday 3 October 2026");
  });

  it("zero duration: a 00:00 length gives 0 hours and £0, never 24 hours or a negative", () => {
    expect(paidHours({ start: "09:00", end: "09:00" })).toBe(0);
    expect(paidHours({ start: "09:00", end: "09:30", breakMinutes: 60 })).toBe(0);
    const z = enrichShifts([saved({ id: "z", date: "2026-10-01", employer: "Ross", start: "09:00", end: "09:00" })])[0];
    expect(shiftTimesheet(z, TODAY)).toMatchObject({ workedHours: 0, gross: 0, realHourlyRate: null });
  });

  it("missing actual clock data: actual is null, never guessed", () => {
    const t = shiftTimesheet(get("r1"), TODAY);
    expect(t.actual).toBeNull();
    expect(t.difference).toBeNull();
    expect(t.breakMinutes).toBeNull();
    expect(t.workedHours).toBe(5.25);
    expect(t.gross).toBe(78.75);
  });

  it("shift with travel shows travel and real hourly rate; without travel shows neither", () => {
    expect(shiftTimesheet(get("t1"), TODAY)).toMatchObject({ travel: 6, realHourlyRate: 10.74 }); // (91.08 - 6) / 7.92
    expect(shiftTimesheet(get("r1"), TODAY)).toMatchObject({ travel: null, realHourlyRate: null });
  });

  it("paid and unpaid status", () => {
    expect(shiftTimesheet(get("t2"), TODAY).status).toBe("Paid");
    expect(shiftTimesheet(get("r1"), TODAY).status).toBe("Unpaid");
  });
});

describe("actual times are joined to the shift date (never TIME minus TIME)", () => {
  const at = (date, actualStart, actualEnd, breakMinutes) => ({ date, start: "09:00", end: "17:00", actualStart, actualEnd, breakMinutes });

  it("same day: 09:00 to 17:00 on Tue 6 Oct is 8h, both on 6 Oct", () => {
    expect(actualInterval(at("2026-10-06", "09:00", "17:00"))).toEqual({ start: "2026-10-06T09:00", end: "2026-10-06T17:00", minutes: 480, overnight: false });
    expect(paidHours(at("2026-10-06", "09:00", "17:00"))).toBe(8);
  });

  it("overnight: 20:07 on Sat 3 Oct to 01:22 is clock out on Sun 4 Oct, 5h 15m", () => {
    expect(actualInterval(at("2026-10-03", "20:07", "01:22"))).toEqual({ start: "2026-10-03T20:07", end: "2026-10-04T01:22", minutes: 315, overnight: true });
    expect(paidHours(at("2026-10-03", "20:07", "01:22"))).toBe(5.25);
  });

  it("midnight: clock out at 00:00 is midnight at the end of the shift date; clock in at 00:00 is the start of it", () => {
    expect(actualInterval(at("2026-10-06", "16:00", "00:00"))).toMatchObject({ end: "2026-10-07T00:00", minutes: 480, overnight: true });
    expect(actualInterval(at("2026-10-06", "00:00", "08:00"))).toMatchObject({ start: "2026-10-06T00:00", end: "2026-10-06T08:00", minutes: 480, overnight: false });
    expect(actualInterval(at("2026-10-31", "22:00", "00:00"))).toMatchObject({ end: "2026-11-01T00:00", minutes: 120 }); // month end
    expect(actualInterval(at("2026-12-31", "20:00", "02:00"))).toMatchObject({ end: "2027-01-01T02:00", minutes: 360 }); // year end
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("zero break: none, 0, blank or null leaves the actual time as it is", () => {
    for (const b of [undefined, null, "", 0, "0"]) expect(paidHours(at("2026-10-03", "20:07", "01:22", b)), String(b)).toBe(5.25);
  });

  it("break duration comes off the actual time (30m, 45m, 1h 30m) and never makes it negative", () => {
    expect(paidHours(at("2026-10-06", "09:07", "17:32", 30))).toBe(7.92); // 8h 25m less 30m = 7h 55m
    expect(paidHours(at("2026-10-03", "20:07", "01:22", 45))).toBe(4.5);
    expect(paidHours(at("2026-10-03", "20:07", "01:22", "90"))).toBe(3.75);
    expect(paidHours(at("2026-10-06", "09:00", "09:20", 30))).toBe(0);
  });

  it("the date matters: the nights the clocks change count the real time worked", () => {
    // Clocks go back at 02:00 BST on Sun 25 Oct 2026: 22:00 to 06:00 is 9 hours.
    expect(actualInterval(at("2026-10-24", "22:00", "06:00")).minutes).toBe(540);
    // Clocks go forward at 01:00 GMT on Sun 29 Mar 2026: 22:00 to 06:00 is 7 hours.
    expect(actualInterval(at("2026-03-28", "22:00", "06:00")).minutes).toBe(420);
    // The same times on an ordinary night: 8 hours.
    expect(actualInterval(at("2026-10-17", "22:00", "06:00")).minutes).toBe(480);
  });

  it("no actual times, or no date: nothing is guessed (scheduled hours are used for pay)", () => {
    expect(actualInterval({ date: "2026-10-06", actualStart: "09:00" })).toBeNull();
    expect(actualInterval({ actualStart: "09:00", actualEnd: "17:00" })).toBeNull();
    expect(paidHours({ date: "2026-10-06", start: "20:00", end: "01:15", breakMinutes: 15 })).toBe(5);
  });

  it("the shift timesheet carries the joined date and times", () => {
    expect(shiftTimesheet(get("r2"), TODAY).actual).toMatchObject({ startAt: "2026-10-03T20:07", endAt: "2026-10-04T01:22", hours: 5.25, overnight: true });
  });
});

describe("saving: the existing data path", () => {
  it("a shift without timesheet details saves exactly the same columns and hours as before", () => {
    const row = shiftToRow({ date: "2026-10-03", start: "20:00", end: "01:15", rate: "15", notes: "", travelCost: "0" }, "u1");
    expect(row.hours).toBe(5.25);
    expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["actual_start_time"]));
    expect("break_minutes" in row).toBe(false);
  });

  it("timesheet details are saved to the same shift record, and read back", () => {
    const row = shiftToRow({ date: "2026-10-06", start: "09:00", end: "17:00", rate: "11.5", notes: "", travelCost: "0", actualStart: "09:07", actualEnd: "17:32", breakMinutes: "30" }, "u1");
    expect(row).toMatchObject({ hours: 7.92, actual_start_time: "09:07", actual_end_time: "17:32", break_minutes: 30 });
    const back = rowToShift({ ...row, id: "x", start_time: "09:00:00", end_time: "17:00:00", actual_start_time: "09:07:00", actual_end_time: "17:32:00" });
    expect(back).toMatchObject({ actualStart: "09:07", actualEnd: "17:32", breakMinutes: 30 });
  });

  it("clearing them on edit sends nulls (and the hours go back to scheduled)", () => {
    const form = { ...formFromShift({ ...get("t1") }), actualStart: "", actualEnd: "", breakMinutes: "" };
    const row = shiftToRow(form, "u1");
    expect(row).toMatchObject({ actual_start_time: null, actual_end_time: null, break_minutes: null, hours: 8 });
  });

  it("validation: both clock times or neither, and a break shorter than the shift", () => {
    const base = { date: "2026-10-06", start: "09:00", end: "17:00", rate: "12" };
    expect(validateShift({ ...base, actualStart: "09:07" }).errors.actualEnd).toMatch(/clocked out/);
    expect(validateShift({ ...base, actualEnd: "17:00" }).errors.actualStart).toMatch(/clocked in/);
    expect(validateShift({ ...base, breakMinutes: "480" }).errors.breakMinutes).toMatch(/shorter/);
    expect(validateShift({ ...base, breakMinutes: "3o" }).errors.breakMinutes).toMatch(/whole minutes/);
    expect(validateShift({ ...base, actualStart: "09:07", actualEnd: "17:32", breakMinutes: "30" }).errors).toEqual({});
  });
});

describe("choosing shifts to export", () => {
  it("specific shift selection: only that shift, never the employer's other shifts", () => {
    expect(shiftsForExport(all, { period: "selected", shiftId: "r1", employer: "Ross", today: TODAY }).map((s) => s.id)).toEqual(["r1"]);
  });
  it("employer filtering", () => {
    expect(shiftsForExport(all, { employer: "Tesco", today: TODAY }).map((s) => s.id)).toEqual(["t2", "t1"]);
  });
  it("period filtering (this month, last month) by UK date strings", () => {
    expect(shiftsForExport(all, { employer: "Tesco", period: "thisMonth", today: TODAY }).map((s) => s.id)).toEqual(["t1"]);
    expect(shiftsForExport(all, { employer: "Tesco", period: "lastMonth", today: TODAY }).map((s) => s.id)).toEqual(["t2"]);
  });
  it("unpaid filtering", () => {
    expect(shiftsForExport(all, { employer: "Tesco", unpaidOnly: true, today: TODAY }).map((s) => s.id)).toEqual(["t1"]);
  });
  it("timesheet view periods: worked shifts only, with hours, gross and real hourly rate", () => {
    const future = enrichShifts([saved({ id: "f", date: "2026-10-09", employer: "Ross" })]);
    const week = timesheetPeriod([...all, ...future], "week", TODAY);
    expect(week.range).toEqual({ start: "2026-10-05", end: "2026-10-11" });
    expect(week.shifts.map((s) => s.id)).toEqual(["t1"]);
    expect(week).toMatchObject({ hours: 7.92, gross: 91.08, travel: 6, realRate: 10.74 });
    expect(timesheetPeriod(all, "today", TODAY).shifts).toEqual([]);
    expect(timesheetPeriod(all, "month", TODAY).shifts.map((s) => s.id)).toEqual(["t1", "r2", "r1"]);
  });
});

describe("CSV and PDF content", () => {
  it("CSV data: structured columns, one row per shift, quoted notes, totals for groups", () => {
    const csv = timesheetCSV([get("r1"), get("t1")], TODAY).split("\n");
    expect(csv[0].split(",")).toEqual(CSV_COLUMNS);
    expect(csv[1]).toBe('2026-10-03,Ross,20:00,01:15,,,,5.25,15.00,78.75,,,Unpaid,Finished later due to stock check.');
    expect(csv[2]).toBe("2026-10-06,Tesco,09:00,17:00,09:07,17:32,30,7.92,11.50,91.08,6.00,10.74,Unpaid,");
    expect(csv[3]).toBe("Total,,,,,,,13.17,,169.83,,,,");
    expect(csvField('He said "hi", then left')).toBe('"He said ""hi"", then left"');
    expect(csvField("=SUM(A1)")).toBe("'=SUM(A1)");
  });

  it("single shift CSV has no totals line and only that shift", () => {
    const csv = timesheetCSV([get("r2")], TODAY).split("\n");
    expect(csv).toHaveLength(2);
    expect(timesheetFileName({ employer: "Ross & Co", date: "2026-10-03", ext: "csv" })).toBe("timesheet-ross-co-2026-10-03.csv");
  });

  it("single shift PDF data: labelled SHIFT TIMESHEET, with the recorded details only", () => {
    const html = timesheetHTML({ shifts: [get("r2")], today: TODAY, workerName: "Ibrahim B", single: true });
    expect(html).toMatch(/Shift timesheet/i);
    for (const s of ["Zero<span>Contract", "Ibrahim B", "Ross", "Saturday 3 October 2026", "20:00 to 01:15", "20:07 to 01:22", "Break", "30m", "Worked hours", "4h 45m", "£15.00/h", "£71.25", "Unpaid"]) expect(html, s).toContain(s);
    const noActual = timesheetHTML({ shifts: [get("r1")], today: TODAY, single: true });
    expect(noActual).not.toContain("Actual");
    expect(noActual).not.toContain("Break");
    expect(noActual).toContain("Finished later due to stock check.");
  });

  it("multiple shift PDF keeps the table with totals", () => {
    const html = timesheetHTML({ shifts: [get("t2"), get("t1")], today: TODAY, employer: "Tesco", periodLabel: "All shifts" });
    expect(html).toContain("Timesheet");
    expect(html).toContain("2 shifts.");
    expect(html).toContain("£183.08"); // 92.00 + 91.08
  });
});

describe("screens", () => {
  it("View timesheet → Save as PDF exports only the selected shift", async () => {
    await act(async () => root.render(<ShiftTimesheet shift={get("r1")} today={TODAY} workerName="Ibrahim B" onClose={() => {}} />));
    const text = document.body.textContent;
    for (const s of ["Shift timesheet", "Ross", "Saturday 3 October 2026", "20:00 → 01:15", "5h 15m", "£78.75", "Unpaid", "Finished later due to stock check."]) expect(text, s).toContain(s);
    expect(text).not.toContain("Clocked");
    expect(text).toContain("No clock in or out recorded.");
    await click(button("Save as PDF"));
    expect(printed).toHaveLength(1);
    expect(printed[0]).toContain("Shift timesheet");
    expect(printed[0]).not.toContain("Tesco");
    expect((printed[0].match(/Saturday 3 October 2026/g) || []).length).toBeGreaterThan(0);
    await click(button("CSV"));
    expect(downloaded[0].name).toBe("timesheet-ross-2026-10-03.csv");
    expect(downloaded[0].text.split("\n")).toHaveLength(2);
  });

  it("the shift timesheet shows actual, break and difference when recorded", async () => {
    await act(async () => root.render(<ShiftTimesheet shift={get("t1")} today={TODAY} onClose={() => {}} />));
    const text = document.body.textContent;
    for (const s of ["09:00 → 17:00", "09:07 → 17:32", "Started 7m late", "Finished 32m late", "Break", "30m", "7h 55m", "Travel cost", "£6.00", "Real hourly rate"]) expect(text, s).toContain(s);
  });

  it("Work timesheet: this week's worked shifts each with View timesheet", async () => {
    const onView = vi.fn();
    const onExport = vi.fn();
    await act(async () => root.render(<TimesheetView shifts={all} today={TODAY} onViewTimesheet={onView} onExport={onExport} onClose={() => {}} />));
    expect(document.body.textContent).toContain("Hours worked");
    expect(document.body.textContent).toContain("Real hourly rate");
    const view = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith("View timesheet"));
    await click(view);
    expect(onView).toHaveBeenCalledWith(expect.objectContaining({ id: "t1" }));
    await click(button("Export by employer and period"));
    expect(onExport).toHaveBeenCalled();
  });

  it("general export still works: employer and period, multiple shifts", async () => {
    await act(async () => root.render(<TimesheetExport shifts={all} employers={[{ name: "Tesco" }, { name: "Ross" }]} profile={{ first_name: "I" }} onClose={() => {}} />));
    await click(button("CSV"));
    const lines = downloaded[0].text.split("\n");
    expect(lines.slice(1, -1).every((l) => l.includes(",Tesco,"))).toBe(true);
    expect(lines.at(-1)).toMatch(/^Total,/);
    await click(button("Save as PDF"));
    expect(printed[0]).toContain("Tesco");
    expect(printed[0]).not.toContain("Ross");
  });
});

describe("database change", () => {
  const sql = readFileSync(resolve(cwd(), "supabase/migrations/20261008154434_zc175_shift_timesheet.sql"), "utf8");
  it("adds three nullable columns to shifts, with range and pairing checks, and no RLS change", () => {
    expect(sql).toMatch(/add column actual_start_time time,/);
    expect(sql).toMatch(/add column actual_end_time time,/);
    expect(sql).toMatch(/add column break_minutes integer;/);
    const code = sql.replace(/--.*$/gm, ""); // the checks below are about statements, not comments
    expect(code).not.toMatch(/not null|default /i);
    expect(sql).toMatch(/break_minutes >= 0 and break_minutes <= 1440/);
    expect(sql).toMatch(/\(actual_start_time is null\) = \(actual_end_time is null\)/);
    expect(code).not.toMatch(/policy|grant|disable row level/i);
  });
  it("contains exactly the three columns and two checks, nothing else", () => {
    const statements = sql.replace(/--.*$/gm, "").split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    expect(statements).toEqual([
      "begin",
      "alter table public.shifts add column actual_start_time time, add column actual_end_time time, add column break_minutes integer",
      "alter table public.shifts add constraint shifts_break_minutes_range check (break_minutes is null or (break_minutes >= 0 and break_minutes <= 1440)), add constraint shifts_actual_times_pair check ((actual_start_time is null) = (actual_end_time is null))",
      "commit",
    ]);
  });
  it("has a rollback", () => {
    const down = resolve(cwd(), "supabase/rollbacks/20261008154434_zc175_shift_timesheet.down.sql");
    expect(existsSync(down)).toBe(true);
    expect(readFileSync(down, "utf8")).toMatch(/drop column if exists actual_start_time/);
  });
});
