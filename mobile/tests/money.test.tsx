// Money (Phase 5): the same figures as the web Money screen, from the shared
// finance engine, with estimates labelled and the tax year take home kept
// apart from the selected period.
import { fireEvent, screen } from "@testing-library/react-native";
import { DataProvider } from "@/data/DataProvider";
import { enrichShifts, moneySummary, monthRange, resolvePeriod, shiftsInPeriod, taxEstimateForShifts } from "@/shared";
import { listShifts } from "@web/services/shiftService";
import { addDaysISO, londonClock } from "@web/lib/finance/home";
import { renderUi } from "./render";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ ...jest.requireActual("expo-router"), useRouter: () => ({ navigate: mockNavigate }) }));

// eslint-disable-next-line import/first
import MoneyScreen from "@/app/(tabs)/money";

type Row = Record<string, unknown>;
const today = londonClock(new Date()).date as string;
const month = monthRange(today) as { start: string; end: string };
let n = 0;
const row = (over: Row): Row => ({ id: `m${++n}`, date: month.start, start_time: "09:00:00", end_time: "17:00:00", hours: 8, rate: 12.5, paid: false, employer: "Acme", travel_cost: 0, ...over });

function db(rows: Row[], profile: Row) {
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => Promise.resolve({ data: rows, error: null }),
      maybeSingle: () => Promise.resolve({ data: table === "profiles" ? profile : null, error: null }),
    };
    return q;
  };
  return { from } as never;
}

const user = { id: "user-1", email: "a@b.c", user_metadata: {} } as never;
async function renderMoney(rows: Row[], profile: Row = { id: "user-1", tax_region: "scotland", settings: {} }) {
  await renderUi(
    <DataProvider supabase={db(rows, profile)} user={user}>
      <MoneyScreen />
    </DataProvider>,
  );
}

describe("Money", () => {
  it("shows the month's earned, unpaid and paid figures from the web engine", async () => {
    const rows = [
      row({ date: month.start, paid: true, travel_cost: 6 }),
      row({ date: month.start < today ? addDaysISO(today, -1) : month.start, paid: false }),
    ];
    await renderMoney(rows);
    // Expected values worked out by the web engine itself.
    const { shifts } = await listShifts(db(rows, {}));
    const enriched = enrichShifts(shifts);
    const m = moneySummary(shiftsInPeriod(enriched, resolvePeriod({ kind: "month", today })), today) as { earned: number; paid: number };
    expect(await screen.findByText(/^Earned · /)).toBeTruthy();
    expect(screen.getAllByLabelText(new RegExp(`^£${m.earned.toFixed(2)}`)).length).toBeGreaterThan(0);
    expect(screen.getByLabelText(new RegExp(`^£${m.paid.toFixed(2)}, Paid`))).toBeTruthy();
    expect(screen.getByText("Earnings breakdown")).toBeTruthy();
    expect(screen.getByText("Includes estimates")).toBeTruthy();
  });

  it("labels the take home as the whole tax year, never the period", async () => {
    const rows = [row({ date: today })];
    await renderMoney(rows);
    const { shifts } = await listShifts(db(rows, {}));
    const est = taxEstimateForShifts(enrichShifts(shifts), { tax_region: "scotland", settings: {} }, today) as { taxYear: { key: string } };
    const year = `${est.taxYear.key.replace("-", "/")} tax year`;
    expect(await screen.findByText(`Estimated take home, ${year}`)).toBeTruthy();
    expect(screen.getByText("Estimate")).toBeTruthy();
    expect(screen.getByText(/Not the period selected above/)).toBeTruthy();
    await fireEvent.press(screen.getByText("See the maths"));
    expect(screen.getByText(`Gross earnings, ${year}`)).toBeTruthy();
  });

  it("opens the breakdown on the key rows, with the rest a tap away", async () => {
    await renderMoney([row({ date: today })]);
    expect(await screen.findByText("Gross pay")).toBeTruthy();
    expect(screen.queryByText("Hours")).toBeNull();
    await fireEvent.press(screen.getByText("See full breakdown"));
    expect(screen.getByText("Hours")).toBeTruthy();
  });

  it("skips tax estimates when the user chose not to give a tax region", async () => {
    await renderMoney([row({ date: today })], { id: "user-1", tax_region: "skip", settings: {} });
    expect(await screen.findByText("Set your tax region in Profile to estimate tax and take home for this period.")).toBeTruthy();
  });

  it("switches period and moves between months", async () => {
    await renderMoney([row({ date: today })]);
    await screen.findByText("This month");
    await fireEvent.press(screen.getByLabelText("Previous month"));
    expect(screen.getByText("Back to this month")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Week" }));
    expect(screen.getByText("This week")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Pay period" }));
    expect(screen.getByText(/No paydays recorded yet/)).toBeTruthy();
  });

  it("starts new users with an add shift prompt", async () => {
    await renderMoney([]);
    expect(await screen.findByText("Your money starts with your first shift")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add a shift"));
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/work", params: { add: expect.any(String) } });
  });

  it("says a period is empty instead of showing zeros, and offers the one before", async () => {
    await renderMoney([row({ date: addDaysISO(month.start, -3) })]);
    expect(await screen.findByText(/^Nothing recorded for /)).toBeTruthy();
    expect(screen.queryByText("Earnings breakdown")).toBeNull();
    await fireEvent.press(screen.getByText("See last month"));
    expect(await screen.findByText("Earnings breakdown")).toBeTruthy();
  });

});
