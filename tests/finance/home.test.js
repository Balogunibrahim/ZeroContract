// ZC 040: Home screen data.
import { describe, it, expect } from "vitest";
import {
  londonClock, nextUpcomingShift, dayLabel, isOvernight, weekRange, weekSummary,
  unpaidSummary, homeInsight, greetingFor, addDaysISO, whenPhrase,
} from "../../src/lib/finance/home.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { formatHours } from "../../src/lib/format.js";

const S = (o) => ({ hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });

describe("clock and labels (UK time)", () => {
  it("londonClock uses BST in summer", () => {
    expect(londonClock(new Date("2026-07-01T23:30:00Z"))).toEqual({ date: "2026-07-02", minutes: 30 });
    expect(londonClock(new Date("2026-12-01T09:15:00Z"))).toEqual({ date: "2026-12-01", minutes: 555 });
  });
  it("dayLabel", () => {
    expect(dayLabel("2026-10-06", "2026-10-06")).toBe("Today");
    expect(dayLabel("2026-10-07", "2026-10-06")).toBe("Tomorrow");
    expect(dayLabel("2026-10-09", "2026-10-06")).toBe("Friday");
    expect(dayLabel("2026-10-15", "2026-10-06")).toMatch(/^Thu 15 Oct/);
  });
  it("whenPhrase reads naturally", () => {
    expect(whenPhrase("2026-10-06", "2026-10-06")).toBe("today");
    expect(whenPhrase("2026-10-09", "2026-10-06")).toBe("on Friday");
  });
  it("greeting by UK time", () => {
    expect(greetingFor(8 * 60)).toBe("Good morning");
    expect(greetingFor(12 * 60)).toBe("Good afternoon");
    expect(greetingFor(18 * 60)).toBe("Good evening");
  });
  it("addDaysISO across month and year ends", () => {
    expect(addDaysISO("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("formatHours", () => {
    expect(formatHours(8)).toBe("8h");
    expect(formatHours(7.75)).toBe("7h 45m");
    expect(formatHours(0.5)).toBe("30m");
    expect(formatHours(0)).toBe("0m");
  });
});

describe("next shift", () => {
  const shifts = enrichShifts([
    S({ id: 1, date: "2026-10-06", start: "06:00", end: "14:00" }),
    S({ id: 2, date: "2026-10-06", start: "18:00", end: "22:00" }),
    S({ id: 3, date: "2026-10-07", start: "22:00", end: "06:00" }),
  ]);

  it("skips a shift that already finished today", () => {
    expect(nextUpcomingShift(shifts, { date: "2026-10-06", minutes: 15 * 60 }).id).toBe(2);
  });
  it("a shift in progress still counts", () => {
    expect(nextUpcomingShift(shifts, { date: "2026-10-06", minutes: 10 * 60 }).id).toBe(1);
  });
  it("an overnight shift is still current after midnight", () => {
    expect(isOvernight(shifts[2])).toBe(true);
    expect(nextUpcomingShift(shifts, { date: "2026-10-08", minutes: 3 * 60 }).id).toBe(3);
    expect(nextUpcomingShift(shifts, { date: "2026-10-08", minutes: 7 * 60 })).toBeNull();
  });
  it("shifts without times last the whole day", () => {
    const noTimes = enrichShifts([S({ id: 9, date: "2026-10-06" })]);
    expect(nextUpcomingShift(noTimes, { date: "2026-10-06", minutes: 23 * 60 }).id).toBe(9);
  });
});

describe("this week", () => {
  it("Monday start by default, Sunday when chosen", () => {
    expect(weekRange("2026-10-07")).toEqual({ start: "2026-10-05", end: "2026-10-11" }); // Wed
    expect(weekRange("2026-10-05")).toEqual({ start: "2026-10-05", end: "2026-10-11" }); // Mon
    expect(weekRange("2026-10-11")).toEqual({ start: "2026-10-05", end: "2026-10-11" }); // Sun
    expect(weekRange("2026-10-07", "Sun")).toEqual({ start: "2026-10-04", end: "2026-10-10" });
  });

  it("worked so far, real rate after travel, and what's scheduled", () => {
    const shifts = enrichShifts([
      S({ date: "2026-10-04", hours: 8 }), // last week (Sunday)
      S({ date: "2026-10-05", hours: 8, travelCost: 5.6 }), // £100
      S({ date: "2026-10-06", hours: 6, travelCost: 5.6 }), // £75
      S({ date: "2026-10-07", hours: 8 }), // today: scheduled
      S({ date: "2026-10-10", hours: 4 }), // later this week
    ]);
    const w = weekSummary(shifts, "2026-10-07");
    expect(w).toMatchObject({ earned: 175, hours: 14, travel: 11.2, workedCount: 2, scheduledEarnings: 150, scheduledCount: 2 });
    expect(w.realRate).toBe(11.7); // (175 − 11.20) / 14
  });

  it("no hours worked: real rate is null, not 0 or NaN", () => {
    expect(weekSummary([], "2026-10-07").realRate).toBeNull();
  });
});

describe("money to chase", () => {
  it("counts completed unpaid shifts only", () => {
    const shifts = enrichShifts([
      S({ date: "2026-10-01" }),
      S({ date: "2026-10-02", paid: true }),
      S({ date: "2026-10-07" }), // today: not completed yet
    ]);
    expect(unpaidSummary(shifts, "2026-10-07")).toMatchObject({ count: 1, amount: 100 });
  });
});

describe("Zero says (priority order, neutral wording)", () => {
  const today = "2026-10-07";
  const run = (list, clockMinutes = 9 * 60) => {
    const enriched = enrichShifts(list);
    const next = nextUpcomingShift(enriched, { date: today, minutes: clockMinutes });
    return homeInsight({ enriched, today, next, week: weekSummary(enriched, today), unpaid: unpaidSummary(enriched, today) });
  };

  it("1. pay past its payday", () => {
    const i = run([S({ date: "2026-09-28", payday: "2026-10-03" }), S({ date: "2026-10-01" }), S({ date: "2026-10-09", start: "06:00", end: "14:00" })]);
    expect(i.id).toBe("overdue");
    expect(i.text).toMatch(/^£100\.00 from Tesco was due on Sat 3 Oct and is still marked unpaid\.$/);
    expect(i.action.target).toBe("planner");
  });
  it("2. unpaid completed shifts (spec example)", () => {
    const i = run([S({ date: "2026-10-01" }), S({ date: "2026-10-02", hours: 6.736 })]);
    expect(i.id).toBe("unpaid");
    expect(i.text).toBe("You have £184.20 from 2 completed shifts still marked unpaid.");
  });
  it("3. payday within a week", () => {
    const i = run([S({ date: "2026-10-07", start: "06:00", end: "14:00", payday: "2026-10-09" })]);
    expect(i).toMatchObject({ id: "payday", text: "Payday on Friday: £100.00 expected from 1 shift." });
  });
  it("4. nothing planned", () => {
    expect(run([S({ date: "2026-10-01", paid: true })]).id).toBe("no-shifts");
    expect(run([]).action.target).toBe("addShift");
  });
  it("5. travel eating into pay this week", () => {
    const i = run([S({ date: "2026-10-05", paid: true, travelCost: 20 }), S({ date: "2026-10-20", start: "09:00", end: "17:00" })]);
    expect(i).toMatchObject({ id: "travel", text: "Travel took 20% of what you earned this week (£20.00)." });
  });
  it("6. what's scheduled this week", () => {
    const i = run([S({ date: "2026-10-08", start: "09:00", end: "17:00" })]);
    expect(i).toMatchObject({ id: "scheduled", text: "£100.00 more is scheduled this week across 1 shift." });
  });
  it("7. otherwise, the next shift", () => {
    const i = run([S({ date: "2026-10-20", start: "09:00", end: "17:00" })]);
    expect(i.id).toBe("ask");
    expect(i.text).toMatch(/^Your next shift is on Tue 20 Oct, worth £100\.00 before tax \(8h\)\.$/);
  });
  it("never uses accusatory words", () => {
    const texts = [
      run([S({ date: "2026-09-28", payday: "2026-10-03" })]).text,
      run([S({ date: "2026-10-01" })]).text,
    ].join(" ");
    expect(texts).not.toMatch(/underpaid|owe|steal|wrong|fail/i);
  });
});
