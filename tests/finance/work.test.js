// ZC 060: Work screen data.
import { describe, it, expect } from "vitest";
import { shiftStatus, matchesFilter, matchesSearch, workSections, weekView, totalsFor } from "../../src/lib/finance/work.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const TODAY = "2026-10-07"; // Wednesday
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", notes: "", ...o });

describe("shift status", () => {
  it("paid wins over everything", () => {
    expect(shiftStatus(S({ date: "2026-10-01", paid: true }), TODAY)).toBe("paid");
    expect(shiftStatus(S({ date: "2026-10-09", paid: true }), TODAY)).toBe("paid");
  });
  it("today and upcoming", () => {
    expect(shiftStatus(S({ date: TODAY }), TODAY)).toBe("today");
    expect(shiftStatus(S({ date: "2026-10-08" }), TODAY)).toBe("upcoming");
  });
  it("completed and unpaid; overdue only once its payday has passed", () => {
    expect(shiftStatus(S({ date: "2026-10-01" }), TODAY)).toBe("unpaid");
    expect(shiftStatus(S({ date: "2026-10-01", payday: "2026-10-10" }), TODAY)).toBe("unpaid");
    expect(shiftStatus(S({ date: "2026-10-01", payday: TODAY }), TODAY)).toBe("unpaid");
    expect(shiftStatus(S({ date: "2026-10-01", payday: "2026-10-03" }), TODAY)).toBe("overdue");
  });
});

describe("filters and search (same meanings as before)", () => {
  it("upcoming includes today; unpaid is completed and not paid", () => {
    expect(matchesFilter(S({ date: TODAY }), "upcoming", TODAY)).toBe(true);
    expect(matchesFilter(S({ date: TODAY }), "unpaid", TODAY)).toBe(false);
    expect(matchesFilter(S({ date: "2026-10-01" }), "unpaid", TODAY)).toBe(true);
    expect(matchesFilter(S({ date: "2026-10-01", paid: true }), "paid", TODAY)).toBe(true);
    expect(matchesFilter(S({ date: "2026-10-01" }), "all", TODAY)).toBe(true);
  });
  it("search looks at employer, notes, workplace and date", () => {
    expect(matchesSearch(S({ employer: "Asda", date: "2026-10-01" }), "asda")).toBe(true);
    expect(matchesSearch(S({ notes: "Cover for Sam", date: "2026-10-01" }), "sam")).toBe(true);
    expect(matchesSearch(S({ date: "2026-10-01" }), "2026-10")).toBe(true);
    expect(matchesSearch(S({ date: "2026-10-01" }), "morrisons")).toBe(false);
    expect(matchesSearch(S({ date: "2026-10-01" }), "  ")).toBe(true);
  });
});

describe("list sections", () => {
  const shifts = enrichShifts([
    S({ id: 1, date: "2026-09-28", paid: true }),
    S({ id: 2, date: "2026-10-01" }),
    S({ id: 3, date: "2026-10-06", hours: 6 }),
    S({ id: 4, date: TODAY, start: "18:00", end: "22:00", hours: 4 }),
    S({ id: 5, date: TODAY, start: "06:00", end: "10:00", hours: 4 }),
    S({ id: 6, date: "2026-10-12" }),
    S({ id: 7, date: "2026-10-09" }),
  ]);

  it("today first (by start time), upcoming soonest first, completed most recent first", () => {
    const s = workSections(shifts, TODAY);
    expect(s.today.map((x) => x.id)).toEqual([5, 4]);
    expect(s.upcoming.map((x) => x.id)).toEqual([7, 6]);
    expect(s.completed.map((x) => x.id)).toEqual([3, 2, 1]);
    expect(s.total).toBe(7);
  });
  it("caps completed and reports how many are hidden", () => {
    const s = workSections(shifts, TODAY, { completedLimit: 2 });
    expect(s.completed.map((x) => x.id)).toEqual([3, 2]);
    expect(s.hiddenCompleted).toBe(1);
  });
  it("filters apply before sectioning; totals follow the filter", () => {
    const s = workSections(shifts, TODAY, { filter: "unpaid" });
    expect(s.today).toEqual([]);
    expect(s.completed.map((x) => x.id)).toEqual([3, 2]);
    expect(s.totals).toEqual({ count: 2, hours: 14, gross: 175 });
  });
  it("empty input", () => {
    expect(workSections([], TODAY)).toMatchObject({ today: [], upcoming: [], completed: [], total: 0, hiddenCompleted: 0 });
  });
});

describe("week view", () => {
  const shifts = enrichShifts([
    S({ id: 1, date: "2026-10-04" }), // Sunday before
    S({ id: 2, date: "2026-10-05" }),
    S({ id: 3, date: "2026-10-11", hours: 4 }),
    S({ id: 4, date: "2026-10-12" }), // next Monday
  ]);
  it("Monday start: seven days, totals, today marked", () => {
    const w = weekView(shifts, TODAY);
    expect(w.start).toBe("2026-10-05");
    expect(w.end).toBe("2026-10-11");
    expect(w.days).toHaveLength(7);
    expect(w.days[2]).toMatchObject({ date: TODAY, isToday: true });
    expect(w.days[0].shifts.map((s) => s.id)).toEqual([2]);
    expect(w.totals).toEqual({ count: 2, hours: 12, gross: 150 });
    expect(w.isCurrent).toBe(true);
  });
  it("Sunday start and moving between weeks", () => {
    expect(weekView(shifts, TODAY, "Sun").start).toBe("2026-10-04");
    const next = weekView(shifts, TODAY, "Mon", 1);
    expect(next).toMatchObject({ start: "2026-10-12", end: "2026-10-18", isCurrent: false });
    expect(next.totals.count).toBe(1);
    expect(weekView(shifts, TODAY, "Mon", -1).start).toBe("2026-09-28");
  });
  it("crosses month and year ends", () => {
    expect(weekView([], "2026-12-31").start).toBe("2026-12-28");
    expect(weekView([], "2026-12-31").end).toBe("2027-01-03");
  });
  it("totals round to the penny", () => {
    expect(totalsFor([{ hours: 0.1, earnings: 0.1 }, { hours: 0.2, earnings: 0.2 }])).toEqual({ count: 2, hours: 0.3, gross: 0.3 });
  });
});
