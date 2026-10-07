// ZC 082: neutral payroll message.
import { describe, it, expect } from "vitest";
import { payrollMessage } from "../../src/lib/payslipMessage.js";
import { checkPayslip } from "../../src/lib/finance/discrepancy.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const matched = enrichShifts([1, 2, 3, 4].map((i) => ({ id: i, date: `2026-09-2${i}`, hours: 8, rate: 12.5, employer: "Tesco", payday: "2026-10-03" })));
const msg = (payslip) => payrollMessage({ check: checkPayslip({ matched, payslip }), periodLabel: "the payslip paid on 3 Oct 2026", name: "Baloo" });

describe("payroll message", () => {
  it("less than recorded: states both sides and asks a question", () => {
    const m = msg({ grossPay: "350", hoursPaid: "28" });
    expect(m).toContain("4 shifts recorded, 32h in total, which I make £400.00 gross");
    expect(m).toContain("The payslip shows £350.00 for 28h.");
    expect(m).toContain("£50.00 less than I expected");
    expect(m).toContain("let me know if I've missed something");
    expect(m.endsWith("Thanks,\nBaloo")).toBe(true);
  });
  it("more than recorded asks what the extra is for", () => {
    expect(msg({ grossPay: "450" })).toContain("£50.00 more than I expected. Could you let me know what the extra is for");
  });
  it("pay matches but hours differ asks which hours were paid", () => {
    expect(msg({ grossPay: "400", hoursPaid: "30" })).toContain("which hours were paid");
  });
  it("nothing to send when it matches or can't be checked", () => {
    expect(msg({ grossPay: "400" })).toBeNull();
    expect(msg({ grossPay: "" })).toBeNull();
  });
  it("never accusatory", () => {
    const all = [msg({ grossPay: "300" }), msg({ grossPay: "500" }), msg({ grossPay: "400", hoursPaid: "30" })].join(" ");
    expect(all).not.toMatch(/underpaid|owe|steal|wrong|illegal|fault|demand/i);
  });
});
