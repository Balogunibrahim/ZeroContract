// ZC 130: every primary screen has an intentional first time state with a
// next action, instead of blank areas or pages of zeros.
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { functions: { invoke: async () => ({ data: null }) } } }));

const { default: HomeTab } = await import("../../src/tabs/HomeTab.jsx");
const { default: PlannerTab } = await import("../../src/tabs/PlannerTab.jsx");
const { default: MoneyTab } = await import("../../src/tabs/MoneyTab.jsx");
const { default: TravelTab } = await import("../../src/tabs/TravelTab.jsx");
const { default: ZeroTab } = await import("../../src/tabs/ZeroTab.jsx");
const { default: TimesheetExport } = await import("../../src/components/TimesheetExport.jsx");
const { enrichShifts } = await import("../../src/lib/finance/shifts.js");

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const buttons = (html) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]).trim());
const profile = { first_name: "B", tax_region: "scotland", settings: { weekStart: "Mon" } };
const shifts = enrichShifts([{ id: 1, date: "2026-10-05", start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, travelCost: 4, employer: "Tesco" }]);

const screens = {
  Home: (s) => <HomeTab firstName="B" shifts={s} onAddShift={noop} onViewShift={noop} onNavigate={noop} />,
  "Work list": (s) => <PlannerTab future={[]} past={s} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={profile} onAddShift={noop} />,
  "Work week": (s) => <PlannerTab future={[]} past={s} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={profile} onAddShift={noop} initialView="week" />,
  "Work calendar": (s) => <PlannerTab future={[]} past={s} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={profile} onAddShift={noop} initialView="calendar" />,
  Money: (s) => <MoneyTab profile={profile} shifts={s} taxEstimate={null} employers={[]} onAddShift={noop} />,
  Travel: (s) => <TravelTab shiftsWithTravel={s.filter((x) => x.travelCost > 0)} totalTravelCost={0} totalEarnings={0} totalHours={0} onAddShift={noop} />,
  Zero: (s) => <ZeroTab firstName="B" shifts={s} profile={profile} onAddShift={noop} />,
};

describe("first time: every primary screen explains and offers a next action", () => {
  const expected = {
    Home: ["Add your first shift", "Add a shift"],
    "Work list": ["No shifts yet", "Add shift"],
    "Work week": ["No shifts yet", "Add shift"],
    "Work calendar": ["No shifts yet. Add one and it appears on its day", "Add shift"],
    Money: ["Your money starts with your first shift", "Add a shift"],
    Travel: ["No travel costs yet", "Add a shift"],
    Zero: ["I answer from the shifts you log, and there aren't any yet", "Add your first shift"],
  };
  for (const [name, render] of Object.entries(screens)) {
    it(name, () => {
      const html = renderToStaticMarkup(render([]));
      const [message, action] = expected[name];
      expect(text(html)).toContain(message);
      expect(buttons(html)).toContain(action);
      expect(text(html)).not.toMatch(/NaN|undefined|Infinity/);
    });
  }
});

describe("first time: no pages of zeros", () => {
  it("Money hides the period figures and breakdown", () => {
    expect(text(renderToStaticMarkup(screens.Money([])))).not.toMatch(/Earnings breakdown|Still owed|£0\.00/);
  });
  it("Travel hides the zero total and rates", () => {
    const t = text(renderToStaticMarkup(screens.Travel([])));
    expect(t).not.toMatch(/Total spent on travel|£0\.00|−£0/i);
  });
  it("Zero doesn't suggest questions it can't answer yet", () => {
    expect(text(renderToStaticMarkup(screens.Zero([])))).not.toContain("How much will I take home?");
  });
});

describe("with shifts, the first time states don't show", () => {
  it.each(Object.keys(screens))("%s", (name) => {
    const t = text(renderToStaticMarkup(screens[name](shifts)));
    for (const s of ["Add your first shift", "No shifts yet", "Your money starts", "No travel costs yet", "there aren't any yet"]) expect(t).not.toContain(s);
  });
  it("Zero offers its starter questions", () => {
    expect(text(renderToStaticMarkup(screens.Zero(shifts)))).toContain("How much will I take home?");
  });
});

describe("Zero greets for the time of day", () => {
  it("not always 'Evening'", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-08T08:00:00Z")); // 09:00 London
      expect(text(renderToStaticMarkup(screens.Zero(shifts)))).toContain("Good morning, B.");
      vi.setSystemTime(new Date("2026-10-08T13:00:00Z"));
      expect(text(renderToStaticMarkup(screens.Zero(shifts)))).toContain("Good afternoon, B.");
      vi.setSystemTime(new Date("2026-10-08T19:00:00Z"));
      expect(text(renderToStaticMarkup(screens.Zero(shifts)))).toContain("Good evening, B.");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Timesheet", () => {
  const employers = [{ name: "Tesco", rate: 12.5 }];
  it("no shifts: says so instead of an export form of zeros", () => {
    const t = text(renderToStaticMarkup(<TimesheetExport shifts={[]} employers={employers} profile={profile} onClose={noop} />));
    expect(t).toContain("No shifts to export yet.");
    expect(t).not.toContain("Save as PDF");
  });
  it("shifts, but none for this employer: explains how to find some", () => {
    const t = text(renderToStaticMarkup(<TimesheetExport shifts={shifts.map((s) => ({ ...s, employer: "Asda" }))} employers={employers} profile={profile} onClose={noop} />));
    expect(t).toContain("No shifts match. Try another period or employer");
  });
  it("matching shifts: no empty message", () => {
    const t = text(renderToStaticMarkup(<TimesheetExport shifts={shifts} employers={employers} profile={profile} onClose={noop} />));
    expect(t).not.toContain("No shifts match");
    expect(t).toContain("Save as PDF");
  });
});
