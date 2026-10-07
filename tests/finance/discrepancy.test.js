// ZC 081: payslip discrepancy engine. Deterministic and tested.
import { describe, it, expect } from "vitest";
import { checkPayslip, HOURS_TOLERANCE, RESULTS } from "../../src/lib/finance/discrepancy.js";
import { comparePayslip } from "../../src/lib/finance/payslip.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: "2026-10-03", travelCost: 0, employer: "Tesco", ...o });
// 4 shifts × 8h × £12.50 = £400, 32h
const matched = enrichShifts([S({ id: 1, date: "2026-09-28" }), S({ id: 2, date: "2026-09-29" }), S({ id: 3, date: "2026-09-30" }), S({ id: 4, date: "2026-10-01" })]);
const run = (payslip, extra = {}) => checkPayslip({ matched, payslip, period: { type: "payday", payday: "2026-10-03" }, ...extra });

describe("the four results", () => {
  it("only these results exist", () => {
    expect(RESULTS).toEqual(["matched", "partial", "difference", "unverifiable"]);
  });

  it("matched: gross within £1, hours within a quarter hour (or not given)", () => {
    expect(run({ grossPay: "400" }).result).toBe("matched");
    expect(run({ grossPay: "399.01", hoursPaid: "32" }).result).toBe("matched");
    expect(run({ grossPay: "401", hoursPaid: 32 + HOURS_TOLERANCE }).result).toBe("matched");
  });

  it("partial: one of gross and hours matches, the other doesn't", () => {
    expect(run({ grossPay: "400", hoursPaid: "30" }).result).toBe("partial"); // pay matches, hours don't
    expect(run({ grossPay: "360", hoursPaid: "32" }).result).toBe("partial"); // hours match, pay doesn't
  });

  it("difference: gross differs and hours differ or weren't given", () => {
    expect(run({ grossPay: "300", hoursPaid: "24" }).result).toBe("difference");
    expect(run({ grossPay: "450" }).result).toBe("difference");
  });

  it("unverifiable: no recorded shifts, or no usable gross", () => {
    expect(checkPayslip({ matched: [], payslip: { grossPay: "400" } }).result).toBe("unverifiable");
    expect(run({ grossPay: "" }).result).toBe("unverifiable");
    expect(run({ grossPay: "abc" }).result).toBe("unverifiable");
    expect(run({ grossPay: "-5" }).result).toBe("unverifiable");
  });

  it("gross agrees with the existing comparePayslip rule", () => {
    for (const g of ["398.99", "399", "401", "401.01", "350", "450"]) {
      const legacy = comparePayslip(matched, { gross: g, hoursPaid: "" }).kind;
      const now = run({ grossPay: g }).checks.gross.status;
      expect(now === "match").toBe(legacy === "ok");
    }
  });
});

describe("magnitude", () => {
  const r = run({ grossPay: "350", hoursPaid: "28" });
  it("differences in pounds, hours and percent", () => {
    expect(r.checks.gross).toMatchObject({ recorded: 400, payslip: 350, diff: -50, pct: -12.5, status: "differ" });
    expect(r.checks.hours).toMatchObject({ recorded: 32, payslip: 28, diff: -4, pct: -12.5, status: "differ" });
  });
  it("implied rate is shown for information", () => {
    expect(r.checks.rate).toMatchObject({ recorded: 12.5, payslip: 12.5, status: "match" });
    expect(run({ grossPay: "368", hoursPaid: "32" }).checks.rate).toMatchObject({ payslip: 11.5, diff: -1, status: "differ" });
  });
  it("is deterministic: same inputs, same output", () => {
    expect(JSON.stringify(run({ grossPay: "350.004", hoursPaid: "28.001" }))).toBe(JSON.stringify(run({ grossPay: "350.004", hoursPaid: "28.001" })));
  });
  it("tolerates money as typed", () => {
    expect(run({ grossPay: "£400.00" }).result).toBe("matched");
  });
});

describe("possible reasons (neutral)", () => {
  const keys = (r) => r.reasons.map((x) => x.key);
  it("fewer hours paid", () => expect(keys(run({ grossPay: "350", hoursPaid: "28" }))).toContain("fewer_hours"));
  it("same hours, lower pay suggests a different rate", () => {
    const r = run({ grossPay: "368", hoursPaid: "32" });
    expect(keys(r)).toContain("rate");
    expect(keys(r)).not.toContain("rate_seen");
  });
  it("lower pay with no hours given", () => expect(keys(run({ grossPay: "350" }))).toEqual(["unknown_lower"]));
  it("more pay than recorded", () => expect(keys(run({ grossPay: "450" }))).toContain("extra_pay"));
  it("pay matches but hours differ", () => expect(keys(run({ grossPay: "400", hoursPaid: "34" }))).toContain("hours_differ_pay_matches"));
  it("date range periods mention timing", () => {
    expect(keys(checkPayslip({ matched, payslip: { grossPay: "350" }, period: { type: "range", start: "2026-09-28", end: "2026-10-04" } }))).toContain("timing");
  });
  it("net pay that doesn't add up suggests other deductions", () => {
    const r = run({ grossPay: "400", netPay: "330", incomeTax: "30", nationalInsurance: "20" });
    expect(r.otherDeductions).toBe(20);
    expect(keys(r)).toContain("other_deductions");
    expect(run({ grossPay: "400", netPay: "350", incomeTax: "30", nationalInsurance: "20" }).otherDeductions).toBeNull();
  });
  it("never accusatory", () => {
    const all = [run({ grossPay: "300", hoursPaid: "20" }), run({ grossPay: "500" }), run({ grossPay: "368", hoursPaid: "32" })]
      .flatMap((r) => [...r.reasons.map((x) => x.text), r.action.text]).join(" ");
    expect(all).not.toMatch(/underpaid|owe[sd]?\b|steal|wrong|fault|illegal|cheat|fail/i);
  });
});

describe("recommended action", () => {
  it("matched with unpaid shifts suggests marking them paid", () => {
    expect(run({ grossPay: "400" }).action.key).toBe("mark_paid");
    const paid = matched.map((s) => ({ ...s, paid: true }));
    expect(checkPayslip({ matched: paid, payslip: { grossPay: "400" } }).action.key).toBe("none");
  });
  it("lower pay: check shifts, then contact payroll", () => expect(run({ grossPay: "300" }).action.key).toBe("contact"));
  it("higher pay: check for holiday pay or bonus", () => expect(run({ grossPay: "450" }).action.key).toBe("review_extra"));
  it("nothing to compare", () => {
    expect(checkPayslip({ matched: [], payslip: { grossPay: "400" } }).action.key).toBe("add_shifts");
    expect(run({ grossPay: "" }).action.key).toBe("enter_gross");
  });
});

describe("deductions", () => {
  const profile = { tax_region: "rest_of_uk", other_income: 20000, settings: {} };
  it("payslip deductions are summed; the recorded side is an estimate for information only", () => {
    const r = run({ grossPay: "400", incomeTax: "40", nationalInsurance: "12", pension: "8" }, { allShifts: matched, profile });
    expect(r.checks.deductions.payslip).toBe(60);
    expect(r.checks.deductions.status).toBe("info");
    expect(typeof r.checks.deductions.recorded).toBe("number");
    expect(r.result).toBe("matched"); // deductions never change the result
  });
  it("no deductions entered: nothing to compare", () => {
    expect(run({ grossPay: "400" }).checks.deductions).toMatchObject({ payslip: null, diff: null });
  });
});
