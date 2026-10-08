// ZC 170: the Zero landing's figures come from the existing finance engine.
import { describe, it, expect } from "vitest";
import { zeroSnapshot, zeroInsight, QUICK_ACTIONS, POPULAR_QUESTIONS, ONBOARDING_TEXT } from "../../src/lib/zeroLanding.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { periodTaxShare } from "../../src/lib/finance/breakdown.js";

const today = "2026-10-08";
const profile = { tax_region: "scotland", other_income: 0, settings: {} };
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: true, travelCost: 0, employer: "Tesco", ...o });

describe("snapshot", () => {
  const shifts = enrichShifts([S({ id: 1, date: "2026-05-04", hours: 800, rate: 15 }), S({ id: 2, date: "2026-10-02", hours: 40, rate: 15 })]);
  const est = taxEstimateForShifts(shifts, profile, today);

  it("take home for the tax year is the existing estimate; this month is the Money period share", () => {
    const snap = zeroSnapshot({ shifts, taxEstimate: est, profile, today });
    const month = periodTaxShare({ allShifts: shifts, selected: [shifts[1]], profile });
    expect(snap).toMatchObject({ kind: "take_home", amount: Math.round(est.estimatedTakeHome * 100) / 100, gross: 12600, yearLabel: "2026/27 tax year", month: month.takeHome });
  });

  it("this month is left out when nothing was earned this month", () => {
    const only = enrichShifts([S({ id: 1, date: "2026-05-04", hours: 800, rate: 15 })]);
    expect(zeroSnapshot({ shifts: only, taxEstimate: taxEstimateForShifts(only, profile, today), profile, today }).month).toBeNull();
  });

  it("no tax region: gross only, with a pointer to Profile", () => {
    expect(zeroSnapshot({ shifts, taxEstimate: null, profile: { tax_region: "skip" }, today })).toEqual({ kind: "gross", amount: 12600, yearLabel: "This tax year", needsTaxRegion: true });
  });

  it("no shifts: the onboarding state", () => {
    expect(zeroSnapshot({ shifts: [], taxEstimate: null, profile, today })).toEqual({ kind: "empty" });
    expect(ONBOARDING_TEXT).toBe("Add a few shifts and I'll start building your money picture.");
  });
});

describe("insight", () => {
  it("money still owed comes first", () => {
    const shifts = enrichShifts([S({ id: 1, date: "2026-10-01", paid: false }), S({ id: 2, date: "2026-10-03", paid: false, hours: 4.5 }), S({ id: 3, date: "2026-10-10" })]);
    expect(zeroInsight({ shifts, taxEstimate: null, today }).text).toBe("You're still waiting for £156.25 across 2 shifts.");
  });

  it("then what the next (up to 3) shifts are worth before tax", () => {
    const shifts = enrichShifts([S({ id: 1, date: "2026-10-09" }), S({ id: 2, date: "2026-10-10" }), S({ id: 3, date: "2026-10-11" }), S({ id: 4, date: "2026-10-12" })]);
    expect(zeroInsight({ shifts, taxEstimate: null, today }).text).toBe("Your next 3 shifts are worth about £300.00 before tax.");
  });

  it("then how much of each £1 is kept this tax year", () => {
    const shifts = enrichShifts([S({ id: 1, date: "2026-05-04", hours: 1600, rate: 12.5 })]);
    const est = taxEstimateForShifts(shifts, profile, today);
    const pence = Math.round((est.estimatedTakeHome / est.grossEarnings) * 100);
    expect(zeroInsight({ shifts, taxEstimate: est, today }).text).toBe(`You keep about ${pence}p of every £1 you've earned this tax year, after estimated tax and NI.`);
  });

  it("nothing to say without data: no invented insight", () => {
    expect(zeroInsight({ shifts: [], taxEstimate: null, today })).toBeNull();
  });
});

describe("actions and questions", () => {
  it("four quick actions and five popular questions, all asked through Zero", () => {
    expect(QUICK_ACTIONS.map((a) => a.label)).toEqual(["Take home", "Tax", "Payslip", "Money owed"]);
    expect(POPULAR_QUESTIONS.map((q) => q.question)).toEqual(["How much will I take home?", "What money am I still owed?", "Why is my take home lower this month?", "Explain my payslip", "What tax am I paying?"]);
  });
});
