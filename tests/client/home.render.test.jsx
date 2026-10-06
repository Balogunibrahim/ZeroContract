// ZC 040: Home renders the spec hierarchy from real shift data.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import HomeTab from "../../src/tabs/HomeTab.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const NOW = new Date("2026-10-07T08:00:00Z"); // Wed 7 Oct, 09:00 BST
const noop = () => {};
const render = (shifts, extra = {}) =>
  renderToStaticMarkup(<HomeTab firstName="Baloo" shifts={enrichShifts(shifts)} onAddShift={noop} onViewShift={noop} onNavigate={noop} now={NOW} {...extra} />);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const S = (o) => ({ hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });

describe("Home", () => {
  const html = render([
    S({ id: 1, date: "2026-10-05", start: "09:00", end: "17:00", travelCost: 5.6, paid: true }),
    S({ id: 2, date: "2026-10-06", start: "09:00", end: "15:00", hours: 6 }),
    S({ id: 3, date: "2026-10-08", start: "06:00", end: "14:00", travelCost: 5.6, employer: "Asda" }),
  ]);
  const t = text(html);

  it("greets by name with the UK date", () => {
    expect(t).toContain("Good morning, Baloo");
    expect(t).toContain("Wednesday 7 October");
  });

  it("next shift is the first, dominant block (hero card)", () => {
    const heroAt = html.indexOf("zc-card--hero");
    expect(heroAt).toBeGreaterThan(-1);
    expect(heroAt).toBeLessThan(html.indexOf("This week"));
    expect(t).toContain("Tomorrow");
    expect(t).toContain("06:00–14:00");
    expect(t).toContain("Asda");
    expect(t).toContain("£5.60 travel");
    expect(html).toContain('aria-label="£100.00"'); // expected pay
    expect(t).toContain("View shift");
  });

  it("Add shift is the obvious primary action", () => {
    expect(html).toMatch(/zc-btn--primary zc-btn--lg zc-btn--block zc-btn--raised[^>]*>.*Add shift/);
  });

  it("this week: earned, hours, real hourly rate (3 metrics max)", () => {
    expect(t).toContain("£175.00"); // 100 + 75
    expect(t).toContain("14h");
    expect(t).toContain("£12.10"); // (175 − 5.60) / 14 = 12.1
    expect(html.match(/zc-metric__value/g)).toHaveLength(3);
    expect(t).toContain("£100.00 more scheduled");
  });

  it("money to chase shows completed unpaid shifts", () => {
    expect(t).toContain("Still marked unpaid");
    expect(html).toContain('aria-label="£75.00"');
    expect(t).toContain("from 1 completed shift");
    expect(t).toContain("Review unpaid shifts");
  });

  it("Zero says: one actionable insight", () => {
    expect(t).toContain("Zero says");
    expect(t).toContain("You have £75.00 from 1 completed shift still marked unpaid.");
  });
});

describe("Home with nothing planned", () => {
  const t = text(render([S({ date: "2026-10-01", paid: true, start: "09:00", end: "17:00" })]));
  it("explains what to do next", () => {
    expect(t).toContain("No shifts planned");
    expect(t).toContain("Add your next shift");
    expect(t).toContain("All caught up");
    expect(t).toContain("Every completed shift is marked as paid.");
  });
  it("no hours this week shows a dash for real rate, not £NaN", () => {
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
    expect(t).toContain("—");
  });
});

describe("Home with no shifts at all", () => {
  it("renders without errors", () => {
    expect(text(render([]))).toContain("No shifts planned");
  });
});
