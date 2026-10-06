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
    const html = renderToStaticMarkup(<PayslipChecker shifts={shifts} employers={employers} profile={{ first_name: "B" }} onClose={() => {}} />);
    expect(html).toContain('value="payday:2020-10-03"');
    expect(html).toContain('value="payday:2020-09-05"');
    expect(html).toContain("Choose the dates the payslip covers");
    expect(html).not.toContain("Last month"); // old calendar month buttons are gone
    // Defaults to the latest payday (3 Oct), which covers one shift.
    expect(html).toContain('<option value="payday:2020-10-03" selected="">');
    expect(html).toContain("1 shift logged");
  });

  it("shows From / To date fields when no paydays are recorded", () => {
    const shifts = enrichShifts([{ id: 1, date: "2020-09-20", hours: 8, rate: 12.5, employer: "Tesco", payday: null }]);
    const html = renderToStaticMarkup(<PayslipChecker shifts={shifts} employers={employers} profile={{}} onClose={() => {}} />);
    expect(html).toContain('id="zc-period-start"');
    expect(html).toContain('id="zc-period-end"');
  });
});
