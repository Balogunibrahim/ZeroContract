// ZC 061: single shift details.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ShiftDetails from "../../src/components/work/ShiftDetails.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const TODAY = "2026-10-07";
const S = (o) => enrichShifts([{ id: 1, start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", notes: "", workAddress: "", ...o }])[0];
const render = (shift) => renderToStaticMarkup(<ShiftDetails shift={shift} today={TODAY} onClose={noop} onEdit={noop} onTogglePaid={noop} onDelete={noop} />);

describe("completed, unpaid shift with travel", () => {
  const html = render(S({ date: "2026-10-01", start: "22:00", end: "06:00", travelCost: 5.6, travelMode: "driving", distanceKm: 6, payday: "2026-10-03", workAddress: "Tesco Port Glasgow", notes: "Cover" }));
  const t = text(html);
  it("title is the date, employer underneath", () => {
    expect(t).toContain("Thursday 1 October");
    expect(t).toContain("Tesco");
  });
  it("shows time, hours, gross, travel, real hourly rate, payday and payment status", () => {
    expect(t).toContain("Time 22:00–06:00");
    expect(t).toContain("Ends next day");
    expect(t).toContain("Hours 8h");
    expect(t).toContain("Hourly rate £12.50/h");
    expect(t).toContain("Gross £100.00");
    expect(t).toContain("Travel £5.60");
    expect(t).toContain("Drive, 6 km each way");
    expect(t).toContain("Real hourly rate £11.80/h");
    expect(t).toContain("After travel");
    expect(t).toMatch(/Payday Sat,? 3 Oct/);
    expect(t).toContain("Payment Unpaid, payday has passed");
    expect(t).toContain("Overdue");
    expect(t).toContain("Workplace Tesco Port Glasgow");
    expect(t).toContain("Notes Cover");
  });
  it("Mark as paid is the primary action, Edit is next", () => {
    expect(html).toMatch(/zc-btn--primary zc-btn--lg zc-btn--block zc-btn--raised[^>]*>.*?Mark as paid/);
    expect(html.indexOf("Mark as paid")).toBeLessThan(html.indexOf("Edit shift"));
    expect(t).toContain("Delete shift");
    expect(t).not.toContain("Mark as unpaid");
  });
});

describe("upcoming shift", () => {
  const html = render(S({ date: "2026-10-09" }));
  const t = text(html);
  it("Edit is the primary action; no mark paid before it's worked", () => {
    expect(html).toMatch(/zc-btn--primary zc-btn--lg[^>]*>.*?Edit shift/);
    expect(t).not.toContain("Mark as paid");
    expect(t).toContain("Payment Not worked yet");
    expect(t).toContain("Payday Not set");
    expect(t).toContain("Travel None");
    expect(t).toContain("No travel to take off");
  });
});

describe("paid shift", () => {
  it("offers to mark it unpaid", () => {
    const t = text(render(S({ date: "2026-10-01", paid: true })));
    expect(t).toContain("Payment Marked as paid");
    expect(t).toContain("Mark as unpaid");
    expect(t).not.toContain("Mark as paid ");
  });
});

describe("missing data never shows NaN", () => {
  it("no times or rate", () => {
    const t = text(render(S({ date: "2026-10-01", start: "", end: "", hours: 0, rate: 0 })));
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
    expect(t).toContain("Time Not set");
    expect(t).toContain("Real hourly rate Not available");
  });
});
