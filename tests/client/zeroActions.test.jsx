// ZC 092: Zero actions go to the right product state.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ACTIONS, DESTINATIONS, suggestActions } from "../../src/lib/zeroActions.js";
import { resolveScreen } from "../../src/app/navigation.js";
import { localAnswer } from "../../src/lib/zeroLocal.js";
import PlannerTab from "../../src/tabs/PlannerTab.jsx";
import MoneyTab from "../../src/tabs/MoneyTab.jsx";
import { enrichShifts, summariseShifts } from "../../src/lib/finance/shifts.js";
import { taxEstimateForShifts } from "../../src/lib/finance/tax.js";
import { todayISO } from "../../src/lib/finance/dates.js";
import { addDaysISO } from "../../src/lib/finance/home.js";

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const full = {
  unpaidMoney: { shifts: 2 },
  upcomingShifts: [{ date: "2026-10-09" }],
  earningsSummary: { taxYear: { year: "2026/27" } },
  payslipIssues: [],
};
const empty = { unpaidMoney: { shifts: 0 }, upcomingShifts: [], earningsSummary: { taxYear: null }, payslipIssues: [] };

describe("the six actions from the spec", () => {
  it("exist with clear labels", () => {
    expect(Object.keys(ACTIONS)).toEqual(["review_unpaid", "check_payslip", "view_next_shift", "calculate_take_home", "explain_tax", "draft_payroll_message"]);
    for (const a of Object.values(ACTIONS)) expect(a.label.length).toBeGreaterThan(5);
  });
  it("every destination is a real screen", () => {
    for (const [key, d] of Object.entries(DESTINATIONS)) {
      expect(resolveScreen(d.screen), key).toBe(d.screen);
      expect(d.focus).toBeTruthy();
    }
  });
});

describe("choosing actions", () => {
  it("matches the spec starters", () => {
    expect(suggestActions("How much will I take home?", full)).toEqual(["calculate_take_home"]);
    expect(suggestActions("What money am I still owed?", full)).toEqual(["review_unpaid"]);
    expect(suggestActions("Check my next shift", full)).toEqual(["view_next_shift"]);
    expect(suggestActions("Explain my payslip", full)).toEqual(["check_payslip"]);
    expect(suggestActions("Why is my take home lower this month?", full)).toEqual(["calculate_take_home"]);
  });
  it("tax questions offer the explanation; chasing pay offers a draft", () => {
    expect(suggestActions("how is my tax worked out", full)).toEqual(["explain_tax"]);
    expect(suggestActions("help me chase my unpaid pay", full)).toEqual(["review_unpaid", "draft_payroll_message"]);
  });
  it("doesn't offer a draft in reply to a draft", () => {
    expect(suggestActions(DESTINATIONS.draft_payroll_message.focus.ask, full)).toEqual(["review_unpaid"]);
  });
  it("never more than two, never duplicated", () => {
    const a = suggestActions("unpaid payslip tax next shift take home message", full);
    expect(a.length).toBe(2);
    expect(new Set(a).size).toBe(2);
  });
  it("only offers actions there's something to act on", () => {
    expect(suggestActions("what am I owed", empty)).toEqual([]);
    expect(suggestActions("check my next shift", empty)).toEqual([]);
    expect(suggestActions("explain my tax", empty)).toEqual([]);
    expect(suggestActions("write a message to payroll", empty)).toEqual([]);
    expect(suggestActions("hello", full)).toEqual([]);
  });
  it("a payslip that didn't match is surfaced when talking about pay", () => {
    expect(suggestActions("is my pay right", { ...empty, payslipIssues: [{ result: "difference" }] })).toEqual(["check_payslip"]);
  });
});

describe("destinations open the right state", () => {
  const T = todayISO();
  const S = (o) => ({ start: "09:00", end: "17:00", hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });
  const shifts = enrichShifts([S({ id: 1, date: addDaysISO(T, -3) }), S({ id: 2, date: addDaysISO(T, -2), paid: true }), S({ id: 3, date: addDaysISO(T, 2) })]);
  const { past, future } = summariseShifts(shifts, T);
  const profile = { tax_region: "rest_of_uk", other_income: 20000, settings: { zeroPlus: true } };
  const noop = () => {};

  it("Review unpaid opens Work filtered to unpaid", () => {
    const html = renderToStaticMarkup(<PlannerTab future={future} past={past} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={{}} onAddShift={noop} initialFilter={DESTINATIONS.review_unpaid.focus.filter} />);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Unpaid</);
    expect(text(html)).toContain("1 shift ·");
  });
  it("Check a payslip opens the checker on Money (Zero+)", () => {
    const html = renderToStaticMarkup(<MoneyTab profile={profile} shifts={shifts} taxEstimate={taxEstimateForShifts(shifts, profile, T)} employers={[{ name: "Tesco", rate: 12.5 }]} focus={DESTINATIONS.check_payslip.focus} />);
    expect(text(html)).toContain("Upload payslip PDF");
  });
  it("Explain my tax opens Money with the tax year maths showing", () => {
    const html = renderToStaticMarkup(<MoneyTab profile={profile} shifts={shifts} taxEstimate={taxEstimateForShifts(shifts, profile, T)} employers={[]} focus={DESTINATIONS.explain_tax.focus} />);
    expect(text(html)).toContain("Hide the maths");
  });
  it("without focus, Money opens normally", () => {
    const t = text(renderToStaticMarkup(<MoneyTab profile={profile} shifts={shifts} taxEstimate={taxEstimateForShifts(shifts, profile, T)} employers={[]} />));
    expect(t).toContain("See the maths");
    expect(t).not.toContain("Upload payslip PDF");
  });
});

describe("drafting a payroll message works offline too", () => {
  it("lists the unpaid shifts and asks neutrally", () => {
    const shifts = enrichShifts([{ id: 1, date: "2026-10-01", hours: 8, rate: 12.5, employer: "Tesco", paid: false }]);
    const t = localAnswer(DESTINATIONS.draft_payroll_message.focus.ask, { shifts, totalUnpaid: 100, today: "2026-10-07" }).text;
    expect(t).toMatch(/Here's a draft/);
    expect(t).toMatch(/Thu,? 1 Oct \(Tesco\): 8h, £100\.00/);
    expect(t).toMatch(/Could you let me know when these will be paid\?/);
    expect(t).not.toMatch(/underpaid|owe you|illegal/i);
  });
});
