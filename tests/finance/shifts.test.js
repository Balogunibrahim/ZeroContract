// ZC 020 / ZC 022: shift hours, earnings and totals.
import { describe, it, expect } from "vitest";
import {
  calcHours,
  shiftEarnings,
  enrichShifts,
  summariseShifts,
  realHourlyRate,
  employerRates,
} from "../../src/lib/finance/shifts.js";

describe("calcHours: day shifts", () => {
  it.each([
    ["09:00", "17:00", 8],
    ["06:00", "14:00", 8],
    ["08:30", "12:45", 4.25],
    ["09:00", "09:20", 0.33], // rounded to 2dp
    ["09:00", "09:40", 0.67],
  ])("%s to %s = %d hours", (start, end, hours) => {
    expect(calcHours(start, end)).toBe(hours);
  });
});

describe("calcHours: overnight shifts (ZC 022)", () => {
  it.each([
    ["22:00", "06:00", 8],
    ["18:30", "02:15", 7.75],
    ["23:45", "00:15", 0.5],
    ["20:00", "08:00", 12],
    ["00:00", "08:00", 8], // starts at midnight: not overnight
    ["23:00", "00:00", 1], // ends exactly at midnight
  ])("%s to %s = %d hours", (start, end, hours) => {
    expect(calcHours(start, end)).toBe(hours);
  });

  it("overnight gross pay uses the overnight hours", () => {
    const hours = calcHours("22:00", "06:00");
    expect(shiftEarnings(hours, 12.21)).toBe(97.68);
  });
});

describe("calcHours: missing and edge values", () => {
  it("missing start or end gives 0", () => {
    expect(calcHours("", "17:00")).toBe(0);
    expect(calcHours("09:00", "")).toBe(0);
    expect(calcHours(null, undefined)).toBe(0);
  });

  it("start equal to end gives 0, not a 24 hour shift", () => {
    expect(calcHours("09:00", "09:00")).toBe(0);
  });
});

describe("shiftEarnings", () => {
  it("rounds to the penny", () => {
    expect(shiftEarnings(7.75, 11.44)).toBe(88.66);
    expect(shiftEarnings(8, 12.6)).toBe(100.8);
    expect(shiftEarnings(0.33, 12)).toBe(3.96);
  });
});

const SHIFTS = [
  { id: 3, date: "2026-10-08", hours: 8, rate: 12.5, paid: false, payday: "2026-10-31", travelCost: 5.6, employer: "Tesco" },
  { id: 1, date: "2026-09-30", hours: 7.75, rate: 11.44, paid: true, payday: "2026-10-03", travelCost: 0, employer: "Asda" },
  { id: 2, date: "2026-10-05", hours: 6, rate: 12.5, paid: false, payday: "2026-10-31", travelCost: 5.6, employer: "Tesco" },
  { id: 4, date: "2026-10-06", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco" },
];

describe("enrichShifts + summariseShifts", () => {
  const enriched = enrichShifts(SHIFTS);
  const t = summariseShifts(enriched, "2026-10-06");

  it("adds earnings and sorts oldest first", () => {
    expect(enriched.map((s) => s.id)).toEqual([1, 2, 4, 3]);
    expect(enriched.map((s) => s.earnings)).toEqual([88.66, 75, 100, 100]);
  });

  it("past = before today; today counts as upcoming", () => {
    expect(t.past.map((s) => s.id)).toEqual([1, 2]);
    expect(t.future.map((s) => s.id)).toEqual([4, 3]);
    expect(t.nextShift.id).toBe(4);
  });

  it("totals", () => {
    expect(t.totalEarned).toBeCloseTo(163.66, 10);
    expect(t.totalUpcoming).toBe(200);
    expect(t.totalUnpaid).toBe(75); // only past, unpaid shifts
    expect(t.allEarnings).toBeCloseTo(363.66, 10);
    expect(t.totalTravelCost).toBeCloseTo(11.2, 10);
    expect(t.totalHours).toBe(29.75);
  });

  it("next payday is the earliest payday from today onwards", () => {
    expect(t.nextPayday).toBe("2026-10-31");
    expect(summariseShifts(enriched, "2026-10-02").nextPayday).toBe("2026-10-03");
  });

  it("no shifts gives zeros, not errors", () => {
    const z = summariseShifts([], "2026-10-06");
    expect(z).toMatchObject({ totalEarned: 0, totalUnpaid: 0, allEarnings: 0, nextPayday: null, nextShift: null });
  });
});

describe("real hourly rate", () => {
  it("takes travel off before dividing by hours", () => {
    expect(realHourlyRate(100, 5.6, 8)).toBeCloseTo(11.8, 10);
  });
  it("is 0 with no hours", () => {
    expect(realHourlyRate(100, 0, 0)).toBe(0);
  });
  it("per employer, best paying first", () => {
    const rates = employerRates(enrichShifts(SHIFTS));
    // Tesco: (£275 − £11.20 travel) / 22h = £11.99
    expect(rates).toEqual([
      { name: "Tesco", realRate: 11.99, hours: 22, earned: 275, shifts: 3 },
      { name: "Asda", realRate: 11.44, hours: 7.8, earned: 88.66, shifts: 1 },
    ]);
  });
});

describe("ZC 021: predictable results for bad or tied input", () => {
  it("invalid clock times give 0 hours (was NaN)", () => {
    expect(calcHours("aa:bb", "17:00")).toBe(0);
    expect(calcHours("25:00", "17:00")).toBe(0);
    expect(calcHours("09:60", "17:00")).toBe(0);
    expect(calcHours("9am", "5pm")).toBe(0);
  });

  it("single digit hours are still read correctly", () => {
    expect(calcHours("9:00", "17:00")).toBe(8);
  });

  it("non numeric hours or rate give £0 (was NaN)", () => {
    expect(shiftEarnings("abc", 12)).toBe(0);
    expect(shiftEarnings(8, undefined)).toBe(0);
    expect(shiftEarnings(null, null)).toBe(0);
  });

  it("shifts on the same day sort by start time, then id (was unpredictable)", () => {
    const sameDay = enrichShifts([
      { id: "b", date: "2026-10-07", start: "18:00", hours: 6, rate: 12 },
      { id: "a", date: "2026-10-07", start: "06:00", hours: 6, rate: 12 },
      { id: "c", date: "2026-10-07", start: "06:00", hours: 6, rate: 12 },
    ]);
    expect(sameDay.map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(summariseShifts(sameDay, "2026-10-07").nextShift.id).toBe("a"); // the morning shift
  });

  it("money totals are exact to the penny (no 163.66000000000003)", () => {
    const t = summariseShifts(enrichShifts(SHIFTS), "2026-10-06");
    expect(t.totalEarned).toBe(163.66);
    expect(t.allEarnings).toBe(363.66);
    expect(t.totalTravelCost).toBe(11.2);
  });

  it("bad numbers in totals count as 0", () => {
    const t = summariseShifts(enrichShifts([{ date: "2026-01-01", hours: "x", rate: 12, travelCost: "y" }]), "2026-10-06");
    expect(t).toMatchObject({ totalEarned: 0, totalTravelCost: 0, totalHours: 0 });
  });
});
