// Renders the payslip checker without a browser to check the pay period
// picker: payday list when paydays exist, date fields when they don't.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PayslipChecker from "../../src/components/PayslipChecker.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const employers = [{ name: "Tesco", rate: 12.5 }];

describe("PayslipChecker pay period picker", () => {
  it("lists recorded paydays and offers custom dates", () => {
    const shifts = enrichShifts([
      { id: 1, date: "2020-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: "2020-10-03" },
      { id: 2, date: "2020-09-02", hours: 8, rate: 12.5, employer: "Tesco", payday: "2020-09-05" },
    ]);
    const html = renderToStaticMarkup(<PayslipChecker shifts={shifts} employers={employers} profile={{ first_name: "B" }} onClose={() => {}} initialStep="review" />);
    expect(html).toContain('value="payday:2020-10-03"');
    expect(html).toContain('value="payday:2020-09-05"');
    expect(html).toContain("Choose the dates the payslip covers");
    expect(html).not.toContain("Last month"); // old calendar month buttons are gone
    // Defaults to the latest payday (3 Oct), which covers one shift.
    expect(html).toContain('<option value="payday:2020-10-03" selected="">');
    expect(html).toContain("1 shift recorded for");
  });

  it("shows From / To date fields when no paydays are recorded", () => {
    const shifts = enrichShifts([{ id: 1, date: "2020-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: null }]);
    const html = renderToStaticMarkup(<PayslipChecker shifts={shifts} employers={employers} profile={{}} onClose={() => {}} initialStep="review" />);
    expect(html).toContain('id="zc-period-start"');
    expect(html).toContain('id="zc-period-end"');
  });
});

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const base = enrichShifts([{ id: 1, date: "2020-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: "2020-10-03" }]);

describe("ZC 080: upload, review, compare flow", () => {
  it("starts with upload or manual entry, and says the PDF isn't saved", () => {
    const t = text(renderToStaticMarkup(<PayslipChecker shifts={base} employers={employers} profile={{}} onClose={() => {}} />));
    expect(t).toContain("Upload payslip PDF");
    expect(t).toContain("Enter the figures by hand");
    expect(t).toContain("is not saved");
    expect(t).toContain("PDF only, up to 9 MB");
    // Nothing is compared before the figures are reviewed.
    expect(t).not.toContain("Recorded gross");
  });
  it("review step shows every field and compares only on request", () => {
    const html = renderToStaticMarkup(<PayslipChecker shifts={base} employers={employers} profile={{}} onClose={() => {}} initialStep="review" />);
    const t = text(html);
    for (const label of ["Employer", "Pay period", "Gross pay", "Hours paid", "Deductions and net pay"]) expect(t).toContain(label);
    expect(t).toContain("Compare with my shifts");
    expect(t).not.toContain("Recorded gross");
  });
  it("no employers: explains what to do first", () => {
    const t = text(renderToStaticMarkup(<PayslipChecker shifts={[]} employers={[]} profile={{}} onClose={() => {}} />));
    expect(t).toContain("Add an employer to your shifts first");
  });
});

describe("ZC 081 and ZC 082: results screen", () => {
  const four = enrichShifts([1, 2, 3, 4].map((i) => ({ id: i, date: `2020-09-2${i}`, hours: 8, rate: 12.5, employer: "Tesco", payday: "2020-10-03" })));
  const show = (review, extra = {}) =>
    text(renderToStaticMarkup(<PayslipChecker shifts={four} employers={employers} profile={{ first_name: "B" }} onClose={() => {}} onMarkPaid={async () => true} initialStep="result" initialReview={review} {...extra} />));

  it("matched: says so and offers to mark the shifts paid", () => {
    const t = show({ grossPay: "400", hoursPaid: "32" });
    expect(t).toContain("Matched");
    expect(t).toContain("This payslip matches your recorded shifts");
    expect(t).toContain("Mark 4 shifts as paid");
    expect(t).not.toContain("Copy a message to payroll");
  });
  it("partially matched", () => {
    const t = show({ grossPay: "400", hoursPaid: "30" });
    expect(t).toContain("Partially matched");
    expect(t).toContain("The pay matches, but the hours are different");
    expect(t).toContain("2h fewer hours than the 32h you recorded.");
  });
  it("difference found: recorded and payslip hours and gross, with magnitude", () => {
    const t = show({ grossPay: "350", hoursPaid: "28", incomeTax: "20", nationalInsurance: "10" });
    expect(t).toContain("Difference found");
    expect(t).toContain("This payslip does not match the earnings recorded in Zero");
    expect(t).toContain("£50.00 less than the £400.00 you recorded (12.5%).");
    expect(t).toMatch(/Gross pay Differs Recorded £400\.00 Payslip £350\.00 Difference −£50\.00 \(−12\.5%\)/);
    expect(t).toMatch(/Hours Differs Recorded 32h Payslip 28h Difference −4h \(−12\.5%\)/);
    expect(t).toContain("Tax, NI and pension");
    expect(t).toContain("affect the result");
    expect(t).toContain("Zero estimate");
  });
  it("possible reasons and a recommended next step", () => {
    const t = show({ grossPay: "350", hoursPaid: "28" });
    expect(t).toContain("Possible reasons");
    expect(t).toContain("Recommended next step");
    expect(t).toContain("Check your recorded shifts for this period first");
    expect(t).toContain("Copy a message to payroll");
  });
  it("lists the shifts that were compared", () => {
    expect(show({ grossPay: "350" })).toContain("Shifts compared (4)");
  });
  it("copy stays neutral", () => {
    const all = ["350", "450", "400"].map((g) => show({ grossPay: g, hoursPaid: "30" })).join(" ");
    expect(all).not.toMatch(/underpaid|owe[sd]?\b|steal|illegal|fault|cheat/i);
  });
  it("cannot verify points to the fix", () => {
    const t = show({ grossPay: "" });
    expect(t).toContain("Cannot verify");
    expect(t).toContain("Enter the figures");
  });
});
