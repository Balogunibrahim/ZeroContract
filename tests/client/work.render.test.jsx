// ZC 060: Work screen.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PlannerTab from "../../src/tabs/PlannerTab.jsx";
import ShiftRow from "../../src/components/work/ShiftRow.jsx";
import { enrichShifts, summariseShifts } from "../../src/lib/finance/shifts.js";
import { todayISO } from "../../src/lib/finance/dates.js";
import { addDaysISO } from "../../src/lib/finance/home.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const T = todayISO();
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", notes: "", ...o });
const raw = [
  S({ id: 1, date: addDaysISO(T, -9), paid: true, employer: "Paid Co" }),
  S({ id: 2, date: addDaysISO(T, -6), payday: addDaysISO(T, -2), employer: "Late Ltd" }),
  S({ id: 3, date: addDaysISO(T, -1), employer: "Owed Inc", payday: addDaysISO(T, 5) }),
  S({ id: 4, date: T, start: "18:00", end: "02:00", employer: "Night Shift" }),
  S({ id: 5, date: addDaysISO(T, 2), employer: "Soon Plc", notes: "Bring ID" }),
];
const enriched = enrichShifts(raw);
const { past, future } = summariseShifts(enriched, T);
const render = (extra = {}) =>
  renderToStaticMarkup(<PlannerTab future={future} past={past} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={{ settings: { weekStart: "Mon" } }} onAddShift={noop} {...extra} />);

describe("Work list", () => {
  const html = render();
  const t = text(html);

  it("one obvious primary action and the three views", () => {
    expect(html.match(/zc-btn--primary/g)).toHaveLength(1);
    expect(t).toContain("Add shift");
    for (const v of ["List", "Week", "Calendar"]) expect(html).toContain(`>${v}</button>`);
    expect(html).toMatch(/aria-pressed="true"[^>]*>List</);
  });

  it("sections: Today, then Upcoming, then Completed (most recent first)", () => {
    const id = (s) => html.indexOf(`id="work-${s}"`);
    expect(id("today")).toBeGreaterThan(-1);
    expect(id("today")).toBeLessThan(id("upcoming"));
    expect(id("upcoming")).toBeLessThan(id("completed"));
    const at = (s) => t.indexOf(s);
    expect(at("Night Shift")).toBeLessThan(at("Soon Plc"));
    expect(at("Owed Inc")).toBeLessThan(at("Late Ltd"));
    expect(at("Late Ltd")).toBeLessThan(at("Paid Co"));
  });

  it("each row: date, time range, employer, hours, estimated gross and status", () => {
    expect(t).toContain("18:00–02:00 · 8h");
    expect(t).toContain("next day");
    expect(html).toContain('aria-label="£100.00"');
    expect(t).toContain("est. gross");
    expect(t).toContain("Bring ID");
  });

  it("strong, non colour only distinction between statuses", () => {
    for (const st of ["today", "upcoming", "unpaid", "overdue", "paid"]) expect(html).toContain(`zc-shift-row--${st}`);
    for (const word of ["Today", "Upcoming", "Unpaid", "Overdue", "Paid"]) expect(t).toContain(word);
    expect(t).toMatch(/Pay was due \w{3} \d+ \w{3}/);
    expect(t).toMatch(/Pays \w{3} \d+ \w{3}/);
  });

  it("mark paid only on completed unpaid shifts; mark unpaid on paid ones", () => {
    expect(html.match(/>Mark paid</g)).toHaveLength(2);
    expect(html.match(/>Mark unpaid</g)).toHaveLength(1);
  });

  it("simple filtering and a summary of what's shown", () => {
    for (const f of ["All", "Upcoming", "Unpaid", "Paid"]) expect(html).toMatch(new RegExp(`class="zc-chip"[^>]*>${f}<`));
    expect(t).toContain("5 shifts · 40h · £500.00 before tax");
    expect(html).toContain('type="search"');
  });
});

describe("Work week view", () => {
  const html = render({ initialView: "week" });
  const t = text(html);
  it("seven days with totals and navigation", () => {
    expect(html.match(/class="zc-week__day/g)).toHaveLength(7);
    expect(t).toContain("This week");
    expect(html).toContain('aria-label="Previous week"');
    expect(html).toContain('aria-label="Next week"');
    expect(t).toContain("est. gross");
    expect(html).toContain("zc-week__day--today");
  });
});

describe("Work calendar view stays available", () => {
  it("renders the month calendar", () => {
    const html = render({ initialView: "calendar" });
    expect(html).not.toContain("zc-week__day");
    expect(html).not.toContain('type="search"');
  });
});

describe("Work with no shifts", () => {
  it("explains the next step", () => {
    const t = text(renderToStaticMarkup(<PlannerTab future={[]} past={[]} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={{}} onAddShift={noop} />));
    expect(t).toContain("No shifts yet");
    expect(t).toContain("Add your first shift");
  });
});

describe("ShiftRow", () => {
  it("has a descriptive accessible name for the edit target", () => {
    const html = renderToStaticMarkup(<ul><ShiftRow shift={enriched[4]} today={T} onEdit={noop} onTogglePaid={noop} onDelete={noop} onReminder={noop} /></ul>);
    expect(html).toMatch(/aria-label="\w{3} \d+ \w{3}, Soon Plc, 09:00–17:00\. View details"/);
    expect(html).toContain('aria-label="Add a reminder to your calendar"');
    expect(html).toContain('aria-label="Delete shift"');
  });
});
