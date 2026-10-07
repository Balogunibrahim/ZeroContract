// ZC 070: Money screen.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import MoneyTab from "../../src/tabs/MoneyTab.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { todayISO } from "../../src/lib/finance/dates.js";
import { addDaysISO } from "../../src/lib/finance/home.js";
import { monthRange } from "../../src/lib/finance/money.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const T = todayISO();
const month = monthRange(T);
// Keep every shift inside the current month so the default Month view sees them all.
const inMonth = (d) => (d < month.start ? month.start : d > month.end ? month.end : d);
const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });
const profile = { tax_region: "rest_of_uk", other_income: 0, settings: { weekStart: "Mon" } };

const past = T === month.start ? null : addDaysISO(T, -1);
const raw = past
  ? [
      S({ id: 1, date: past, paid: true, travelCost: 5.6 }),
      S({ id: 2, date: past, hours: 6, travelCost: 5.6, employer: "Asda" }),
      S({ id: 3, date: inMonth(addDaysISO(T, 1)) }),
    ]
  : [S({ id: 3, date: T })];
const shifts = enrichShifts(raw);
const render = (extra = {}) =>
  renderToStaticMarkup(
    <MoneyTab profile={profile} shifts={shifts} taxEstimate={taxEstimateForShifts(shifts, profile, T)} baselineEarnings={0} employers={[]} onUpgrade={noop} onOpenTravel={noop} onReviewUnpaid={noop} travelTotal={11.2} travelShiftCount={2} {...extra} />,
  );

describe("Money", () => {
  const html = render();
  const t = text(html);

  it("period filters: Week, Month, Pay period, Custom (Month by default)", () => {
    for (const p of ["Week", "Month", "Pay period", "Custom"]) expect(html).toMatch(new RegExp(`class="zc-chip"[^>]*>${p}<`));
    expect(html).toMatch(/aria-pressed="true"[^>]*>Month</);
    expect(t).toContain("This month");
  });

  it("hierarchy: earned first, then metrics, breakdown, owed, take home", () => {
    const at = (s) => html.indexOf(s);
    expect(at('id="money-earned"')).toBeLessThan(at("zc-money-screen__metrics"));
    expect(at("zc-money-screen__metrics")).toBeLessThan(at('id="money-breakdown"'));
    expect(at('id="money-breakdown"')).toBeLessThan(at('id="money-owed"'));
    expect(at('id="money-owed"')).toBeLessThan(at('id="money-takehome"'));
  });

  it("the core figures are all present", () => {
    for (const label of ["Earned", "Expected", "Unpaid", "Paid", "Real hourly rate", "Estimated take home", "Travel"]) expect(t).toContain(label);
    expect(t).toContain("Income Tax");
    expect(t).toContain("National Insurance");
  });

  it("estimates are labelled and rounded to the pound; actuals keep pence", () => {
    expect(t).toContain("Estimate");
    expect(html).toMatch(/aria-label="about £[\d,]+(, estimate)?"/);
    expect(t).toContain("not financial advice");
    expect(t).toContain("This covers the whole tax year");
  });

  if (past) {
    it("actual figures for the period come from the engine", () => {
      expect(html).toContain('aria-label="£175.00"'); // earned: 100 + 75
      expect(t).toContain("£75.00"); // unpaid (Asda)
      expect(t).toContain("+ £100.00 expected from 1 scheduled shift");
      expect(t).toContain("£11.99/h"); // breakdown covers worked and scheduled: (275 − 11.20) ÷ 22 = 11.99
      expect(t).toContain("Getting to work cost £11.20 on shifts worked in this period, about 6% of what you earned.");
    });
    it("money still owed lists the unpaid shift with its status", () => {
      expect(t).toContain("Still owed");
      expect(t).toContain("Asda");
      expect(t).toContain("Review in Work");
    });
  }

  it("keeps the existing tools", () => {
    expect(t).toContain("Travel costs");
    expect(t).toContain("Compare shifts");
    expect(t).toContain("Check a payslip");
    expect(t).toContain("Zero+");
  });
});

describe("take home is unmistakably a tax year figure", () => {
  const html = render();
  const t = text(html);
  const year = `${taxEstimateForShifts(shifts, profile, T).taxYear.key.replace("-", "/")} tax year`;
  it("heading, figure, legend, maths note and screen reader labels all name the tax year", () => {
    expect(t).toContain(`Estimated take home ${year}`);
    expect(t).toContain(`for the ${year}`);
    expect(t).toContain("Take home (tax year)");
    expect(t).toContain("Whole tax year · 6 Apr");
    expect(t).toContain("not the week, month or pay period selected above");
    expect(t).toContain("Not the period selected above.");
    expect(html).toContain(`aria-label="${year}: Take home (tax year) about`);
    expect(html).toContain('aria-label="Tax year take home, travel and tools"');
  });
  it("the take home heading is the card's accessible name", () => {
    expect(html).toMatch(/aria-labelledby="money-takehome"/);
    expect(html).toMatch(new RegExp(`id="money-takehome"[^>]*>Estimated take home <span class="zc-takehome__scope">${year.replace("/", "\\/")}</span>`));
  });
  it("same label in every period", () => {
    for (const p of ["week", "pay", "custom"]) expect(text(render({ initialPeriod: p }))).toContain(`Estimated take home ${year}`);
  });
});

describe("Money with no tax region", () => {
  it("explains how to get an estimate", () => {
    const t = text(render({ taxEstimate: null }));
    expect(t).toContain("Set your tax region in Profile");
    expect(t).toMatch(/Estimated take home \d{4}\/\d{2} tax year/);
  });
});

describe("Money with no shifts at all (ZC 130)", () => {
  it("shows a first time state with a next action instead of zeros", () => {
    const t = text(renderToStaticMarkup(<MoneyTab profile={profile} shifts={[]} taxEstimate={null} employers={[]} onAddShift={() => {}} />));
    expect(t).toContain("Your money starts with your first shift");
    expect(t).toContain("Add a shift");
    expect(t).toContain("Compare shifts"); // works without data
    expect(t).not.toMatch(/Earnings breakdown|£0\.00|NaN|undefined|Infinity/);
  });
});

describe("Money with no shifts in the period", () => {
  it("renders calmly with zeros and no NaN", () => {
    const old = [{ id: "o", date: "2020-01-06", start: "09:00", end: "17:00", hours: 8, rate: 12.5, earnings: 100, paid: true, travelCost: 0 }];
    const t = text(renderToStaticMarkup(<MoneyTab profile={profile} shifts={old} taxEstimate={null} employers={[]} />));
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
    expect(t).toContain("No shifts worked in this period yet");
    expect(t).toContain("Nothing owed in this period.");
    expect(t).toContain("Not available");
  });
});

describe("Pay period and custom", () => {
  it("pay period with no paydays explains how to set one", () => {
    const t = text(render({ initialPeriod: "pay" }));
    expect(t).toContain("No paydays recorded yet");
  });
  it("custom shows from and to dates", () => {
    const t = text(render({ initialPeriod: "custom" }));
    expect(t).toContain("From");
    expect(t).toContain("To");
  });
});

describe("ZC 071: earnings breakdown", () => {
  const html = render();
  const t = text(html);
  it("shows gross, estimated tax, estimated take home, travel and both hourly rates", () => {
    for (const label of ["Earnings breakdown", "Gross pay", "Income Tax", "National Insurance", "Estimated take home", "Travel", "Left after tax and travel", "Real hourly rate", "Effective hourly rate"]) {
      expect(t).toContain(label);
    }
    expect(t).toContain("Includes estimates");
    expect(t).toContain("after tax and travel, estimate");
  });
  it("explains how a period's tax is worked out", () => {
    expect(t).toMatch(/share of your \d{4}\/\d{2} tax year estimate, in proportion to what you earn in it/);
  });
  it("without a tax region the breakdown shows actual figures and says what's missing", () => {
    const n = text(render({ profile: { tax_region: "skip", settings: {} }, taxEstimate: null }));
    expect(n).toContain("Gross pay");
    expect(n).not.toContain("Effective hourly rate");
    expect(n).toContain("Set your tax region in Profile to estimate tax and take home for this period.");
  });
});
