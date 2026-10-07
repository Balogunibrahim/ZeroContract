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

describe("ZC 081: results come from the discrepancy engine", () => {
  const four = enrichShifts([1, 2, 3, 4].map((i) => ({ id: i, date: `2020-09-2${i}`, hours: 8, rate: 12.5, employer: "Tesco", payday: "2020-10-03" })));
  const show = (review) => text(renderToStaticMarkup(<PayslipChecker shifts={four} employers={employers} profile={{}} onClose={() => {}} initialStep="result" initialReview={review} />));
  it("matched", () => {
    const t = show({ grossPay: "400", hoursPaid: "32" });
    expect(t).toContain("Matched");
    expect(t).toContain("Matches your recorded shifts");
    expect(t).toContain("mark these shifts as paid");
  });
  it("partially matched", () => {
    const t = show({ grossPay: "400", hoursPaid: "30" });
    expect(t).toContain("Partially matched");
    expect(t).toContain("The pay matches, the hours");
  });
  it("difference found, with magnitude, reasons and next step", () => {
    const t = show({ grossPay: "350", hoursPaid: "28" });
    expect(t).toContain("Difference found");
    expect(t).toContain("£50.00 less than your recorded shifts");
    expect(t).toContain("This payslip does not match the earnings recorded in Zero.");
    expect(t).toContain("Possible reasons");
    expect(t).toContain("Next step:");
    expect(t).toContain("Copy a message to your employer");
  });
  it("cannot verify", () => {
    expect(show({ grossPay: "" })).toContain("Cannot verify");
  });
});
