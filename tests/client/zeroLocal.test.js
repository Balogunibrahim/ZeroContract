// ZC 090: Zero's offline answers follow the same behaviour rules.
import { describe, it, expect } from "vitest";
import { localAnswer, ZERO_STARTERS } from "../../src/lib/zeroLocal.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";

const today = "2026-10-07";
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });
const shifts = enrichShifts([
  S({ id: 1, date: "2026-10-01", paid: true }),
  S({ id: 2, date: "2026-10-02" }),
  S({ id: 3, date: "2026-10-09", payday: "2026-10-17", employer: "Asda", start: "06:00", end: "14:00" }),
]);
const profile = { tax_region: "rest_of_uk", other_income: 0, settings: {} };
const ctx = { shifts, taxEstimate: taxEstimateForShifts(shifts, profile, today), totalEarned: 200, totalUnpaid: 100, nextPayday: "2026-10-17", today };
const a = (q, c = ctx) => localAnswer(q, c).text;

describe("starters match the spec", () => {
  it("five opening questions", () => {
    expect(ZERO_STARTERS).toEqual(["How much will I take home?", "What money am I still owed?", "Check my next shift", "Explain my payslip", "Why is my take home lower this month?"]);
  });
  it("every starter gets a relevant offline answer", () => {
    expect(a(ZERO_STARTERS[0])).toMatch(/estimated take home is about £/);
    expect(a(ZERO_STARTERS[1])).toBe("You have £100.00 from 1 completed shift still marked unpaid.");
    expect(a(ZERO_STARTERS[2])).toMatch(/^Your next shift is Fri,? 9 Oct, 06:00–14:00 at Asda, worth £100\.00 before tax \(8h\)\.$/);
    expect(a(ZERO_STARTERS[3])).toMatch(/Check a payslip/);
    expect(a(ZERO_STARTERS[4])).toMatch(/2026\/27 tax year/);
  });
});

describe("behaviour rules offline", () => {
  it("\"owed\" is about unpaid shifts, not tax (was a bug)", () => {
    expect(a("What money am I still owed?")).not.toMatch(/tax/i);
  });
  it("tax figures are labelled as estimates and tied to the tax year", () => {
    expect(a("how much tax should I set aside")).toMatch(/2026\/27 tax year.*estimate/);
  });
  it("missing data says what to add instead of inventing", () => {
    const empty = { shifts: [], taxEstimate: null, totalEarned: 0, totalUnpaid: 0, nextPayday: null, today };
    expect(a("what's my take home", empty)).toMatch(/Set your tax region in Profile/);
    expect(a("when do I get paid", empty)).toMatch(/No payday is set/);
    expect(a("check my next shift", empty)).toMatch(/no shifts planned/);
    expect(a("what am I owed", empty)).toBe("Every completed shift is marked as paid.");
  });
  it("answers are short", () => {
    for (const q of [...ZERO_STARTERS, "best job", "hours worked", "how much have I earned", "hello"]) {
      expect(a(q).split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length).toBeLessThanOrEqual(3);
    }
  });
  it("never accusatory", () => {
    const all = [...ZERO_STARTERS, "owed", "best"].map((q) => a(q)).join(" ");
    expect(all).not.toMatch(/underpaid|steal|cheat|illegal|fault/i);
  });
});
