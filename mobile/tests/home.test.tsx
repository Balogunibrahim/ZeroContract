// Home (Phase 5): real shifts and profile through the shared web services,
// the same figures as the web Home, and every state the web Home has.
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { DataProvider } from "@/data/DataProvider";
import { addDaysISO, londonClock } from "@web/lib/finance/home";
import { renderUi } from "./render";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ ...jest.requireActual("expo-router"), useRouter: () => ({ navigate: mockNavigate }) }));

// eslint-disable-next-line import/first
import HomeScreen from "@/app/(tabs)/index";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown };

/** A Supabase client stand in for the profiles and shifts tables. */
function fakeDb({ shifts = [] as Row[], profile = { id: "user-1", first_name: "Ada", settings: {} } as Row | null } = {}) {
  const calls: { table: string; op: string; arg?: unknown }[] = [];
  const results: { shifts?: () => Result } = {};
  const from = (table: string) => {
    const q = {
      select: () => q,
      order: () => Promise.resolve(results.shifts ? results.shifts() : { data: shifts, error: null }),
      eq: () => q,
      maybeSingle: () => Promise.resolve({ data: profile, error: null }),
      insert: (arg: unknown) => {
        calls.push({ table, op: "insert", arg });
        return { select: () => ({ single: () => Promise.resolve({ data: { ...(arg as Row) }, error: null }) }) };
      },
    };
    calls.push({ table, op: "from" });
    return q;
  };
  return { client: { from } as never, calls, results };
}

const today = londonClock(new Date()).date as string;
const row = (over: Row): Row => ({
  id: String(Math.random()),
  date: today,
  start_time: "09:00:00",
  end_time: "17:00:00",
  hours: 8,
  rate: 12.5,
  paid: false,
  employer: "Acme",
  travel_cost: 0,
  ...over,
});

const user = { id: "user-1", email: "ada@example.com", user_metadata: { first_name: "Ada", tax_region: "scotland" } } as never;

async function renderHome(db: ReturnType<typeof fakeDb>) {
  await renderUi(
    <DataProvider supabase={db.client} user={user}>
      <HomeScreen />
    </DataProvider>,
  );
}

beforeEach(() => mockNavigate.mockClear());

describe("Home", () => {
  it("shows the next shift, this week and money to chase from real shifts", async () => {
    const db = fakeDb({
      shifts: [
        row({ date: addDaysISO(today, -1), paid: false, employer: "Acme" }),
        row({ date: addDaysISO(today, 2), start_time: "10:00:00", end_time: "14:00:00", hours: 4, employer: "Bistro" }),
      ],
    });
    await renderHome(db);
    expect(await screen.findByText("10:00–14:00")).toBeTruthy();
    expect(screen.getByText(/, Ada$/)).toBeTruthy();
    expect(screen.getByText("Bistro")).toBeTruthy();
    expect(screen.getByText("Still marked unpaid")).toBeTruthy();
    expect(screen.getByText("from 1 completed shift")).toBeTruthy();
    expect(screen.getByText("What you've earned")).toBeTruthy();
    // Review opens Work already filtered to the unpaid shifts.
    await fireEvent.press(screen.getByText("Review unpaid shifts"));
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/work", params: { filter: "unpaid", at: expect.any(String) } });
  });

  it("welcomes a new user with no shifts", async () => {
    await renderHome(fakeDb({ shifts: [] }));
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add a shift"));
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/work", params: { add: expect.any(String) } });
  });

  it("says nothing is planned when every shift is in the past", async () => {
    await renderHome(fakeDb({ shifts: [row({ date: addDaysISO(today, -3), paid: true })] }));
    expect(await screen.findByText("No shifts planned")).toBeTruthy();
    expect(screen.getByText("All caught up")).toBeTruthy();
  });

  it("offers a retry when the first load fails, then shows the shifts", async () => {
    const db = fakeDb({ shifts: [row({ date: addDaysISO(today, 1) })] });
    db.results.shifts = () => ({ data: null, error: { message: "Failed to fetch" } });
    await renderHome(db);
    expect(await screen.findByText("Couldn't load your shifts")).toBeTruthy();
    delete db.results.shifts;
    await act(async () => {
      await fireEvent.press(screen.getByText("Try again"));
    });
    expect(await screen.findByText("09:00–17:00")).toBeTruthy();
  });

  it("creates the profile on first sign in from the sign up details", async () => {
    const db = fakeDb({ shifts: [], profile: null });
    await renderHome(db);
    await waitFor(() => expect(db.calls.some((c) => c.table === "profiles" && c.op === "insert")).toBe(true));
    const insert = db.calls.find((c) => c.op === "insert")!.arg as Row;
    expect(insert).toMatchObject({ id: "user-1", first_name: "Ada", tax_region: "scotland" });
    expect(await screen.findByText(/, Ada$/)).toBeTruthy();
  });
});
