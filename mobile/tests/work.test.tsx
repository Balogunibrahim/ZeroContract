// Work (Phase 5): the list and week views, shift details, mark paid, delete,
// and adding and editing shifts through the shared web services.
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { DataProvider } from "@/data/DataProvider";
import { ToastProvider } from "@/components/ui";
import { addDaysISO, londonClock } from "@web/lib/finance/home";
import { renderUi } from "./render";

const mockParams: { add?: string; shift?: string; filter?: string; at?: string } = {};
jest.mock("expo-router", () => ({ ...jest.requireActual("expo-router"), useLocalSearchParams: () => mockParams }));

// eslint-disable-next-line import/first
import WorkScreen from "@/app/(tabs)/work";

type Row = Record<string, unknown>;

/** A Supabase stand in that keeps shift rows, so changes show up on reload. */
function fakeDb(initial: Row[] = [], { employers = [] as Row[] } = {}) {
  let rows = [...initial];
  const calls: { op: string; arg?: unknown; id?: unknown }[] = [];
  let failNext: string | null = null;
  const fail = () => {
    const f = failNext;
    failNext = null;
    return f ? { data: null, error: { message: f } } : null;
  };
  const from = (table: string) => {
    let id: unknown = null;
    let ids: unknown[] | null = null;
    let patch: Row | null = null;
    let op = "select";
    const q = {
      select: () => q,
      order: () => Promise.resolve({ data: [...rows], error: null }),
      eq: (_c: string, v: unknown) => {
        id = v;
        if (op === "update") {
          calls.push({ op: "update", id, arg: patch });
          const err = fail();
          if (err) return { ...q, then: (res: (v: unknown) => void) => res(err), select: () => ({ single: async () => err, maybeSingle: async () => err }) };
          rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
          const row = rows.find((r) => r.id === id);
          const done = { data: row, error: null };
          return { ...q, then: (res: (v: unknown) => void) => res(done), select: () => ({ single: async () => done, maybeSingle: async () => done }) };
        }
        if (op === "delete") {
          calls.push({ op: "delete", id });
          const err = fail();
          if (err) return Promise.resolve(err);
          rows = rows.filter((r) => r.id !== id);
          return Promise.resolve({ data: null, error: null });
        }
        return q;
      },
      in: (_c: string, v: unknown[]) => {
        ids = v;
        return Promise.resolve({ data: null, error: null, ids });
      },
      maybeSingle: () => Promise.resolve({ data: table === "profiles" ? { id: "user-1", first_name: "Ada", settings: { employers } } : null, error: null }),
      insert: (arg: Row) => {
        calls.push({ op: "insert", arg });
        const err = fail();
        const row = { id: arg.id ?? `new-${rows.length}`, ...arg };
        if (!err) rows = [...rows, row];
        const res = err ?? { data: row, error: null };
        return { select: () => ({ single: async () => res }), then: (r: (v: unknown) => void) => r(res) };
      },
      update: (arg: Row) => {
        op = "update";
        patch = arg;
        return q;
      },
      delete: () => {
        op = "delete";
        return q;
      },
    };
    return q;
  };
  const rpc = jest.fn(async (_name: string, args: { p_patch: Row }) => {
    calls.push({ op: "rpc", arg: args.p_patch });
    return { data: [{ id: "user-1", first_name: "Ada", settings: { employers: args.p_patch.employers } }], error: null };
  });
  return { client: { from, rpc } as never, calls, rows: () => rows, failNext: (m: string) => (failNext = m) };
}

const today = londonClock(new Date()).date as string;
let n = 0;
const row = (over: Row): Row => ({
  id: `s${++n}`,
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
const user = { id: "user-1", email: "ada@example.com", user_metadata: {} } as never;

async function renderWork(db: ReturnType<typeof fakeDb>) {
  await renderUi(
    <ToastProvider>
      <DataProvider supabase={db.client} user={user}>
        <WorkScreen />
      </DataProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  delete mockParams.add;
  delete mockParams.shift;
  delete mockParams.filter;
  delete mockParams.at;
});

describe("Work list", () => {
  it("groups shifts into Today, Upcoming and Completed with totals", async () => {
    await renderWork(fakeDb([row({ employer: "Acme" }), row({ date: addDaysISO(today, 2), employer: "Bistro" }), row({ date: addDaysISO(today, -2), employer: "Cafe" })]));
    expect(await screen.findByRole("header", { name: "Upcoming" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Completed" })).toBeTruthy();
    expect(screen.getAllByText("Today").length).toBeGreaterThan(0);
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.getByText("3 shifts · 24h · £300.00 before tax")).toBeTruthy();
  });

  it("filters to unpaid completed shifts", async () => {
    await renderWork(fakeDb([row({ date: addDaysISO(today, 2), employer: "Bistro" }), row({ date: addDaysISO(today, -2), employer: "Cafe" })]));
    await screen.findByText("Bistro");
    await fireEvent.press(screen.getByRole("radio", { name: "Unpaid" }));
    expect(screen.queryByText("Bistro")).toBeNull();
    expect(screen.getByText("Cafe")).toBeTruthy();
  });

  it("marks a completed shift as paid", async () => {
    const db = fakeDb([row({ id: "old", date: addDaysISO(today, -2) })]);
    await renderWork(db);
    await act(async () => {
      await fireEvent.press(await screen.findByText("Mark paid"));
    });
    await waitFor(() => expect(db.calls).toContainEqual({ op: "update", id: "old", arg: { paid: true } }));
    expect(await screen.findByText("Mark unpaid")).toBeTruthy();
    // Every change can be undone from the toast.
    await act(async () => {
      await fireEvent.press(await screen.findByText("Undo"));
    });
    await waitFor(() => expect(db.calls).toContainEqual({ op: "update", id: "old", arg: { paid: false } }));
  });

  it("opens details and deletes only after confirming", async () => {
    const db = fakeDb([row({ id: "x", date: addDaysISO(today, 1), employer: "Bistro" })]);
    await renderWork(db);
    await fireEvent.press(await screen.findByLabelText(/Bistro, 09:00–17:00\. View details/));
    expect(await screen.findByText("Gross, before tax")).toBeTruthy();
    await fireEvent.press(screen.getByText("Delete shift"));
    expect(db.calls.some((c) => c.op === "delete")).toBe(false);
    await act(async () => {
      await fireEvent.press(screen.getAllByText("Delete shift").at(-1)!);
    });
    await waitFor(() => expect(db.calls).toContainEqual({ op: "delete", id: "x" }));
    expect(await screen.findByText("No shifts yet")).toBeTruthy();
  });

  it("shows a week with its totals", async () => {
    await renderWork(fakeDb([row({ employer: "Acme" })]));
    await screen.findByText("Acme");
    await fireEvent.press(screen.getByRole("radio", { name: "Week" }));
    expect(screen.getByText("This week")).toBeTruthy();
    expect(screen.getByLabelText("£100.00, est. gross")).toBeTruthy();
  });
});

describe("Add and edit shift", () => {
  it("adds a shift with the web validation and remembers the new employer", async () => {
    const db = fakeDb([]);
    await renderWork(db);
    await fireEvent.press((await screen.findAllByText("Add shift"))[0]!);
    const sheet = await screen.findByText("Set a start and end time to see what this shift pays.").catch(() => screen.getByText("Add an hourly rate to see what this shift pays."));
    expect(sheet).toBeTruthy();

    // Saving with no rate shows the web message and sends nothing.
    await fireEvent.press(screen.getAllByText("Add shift").at(-1)!);
    expect(await screen.findByText("Enter the hourly rate for this shift.")).toBeTruthy();
    expect(db.calls.some((c) => c.op === "insert")).toBe(false);

    await fireEvent.changeText(screen.getByLabelText(/^Employer/), "Bistro");
    await fireEvent.changeText(screen.getByLabelText(/^Hourly rate/), "12.50");
    expect(screen.getByText("This shift pays")).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getAllByText("Add shift").at(-1)!);
    });
    await waitFor(() => expect(db.calls.some((c) => c.op === "insert")).toBe(true));
    const inserted = db.calls.find((c) => c.op === "insert")!.arg as Row;
    expect(inserted).toMatchObject({ date: today, start_time: "09:00", end_time: "17:00", rate: 12.5, employer: "Bistro", hours: 8, user_id: "user-1" });
    await waitFor(() => expect(db.calls.some((c) => c.op === "rpc")).toBe(true));
    expect((db.calls.find((c) => c.op === "rpc")!.arg as { employers: Row[] }).employers[0]).toMatchObject({ name: "Bistro", rate: 12.5 });
    expect(await screen.findByText("Bistro")).toBeTruthy();
  });

  it("keeps the form open with a message when saving fails", async () => {
    const db = fakeDb([]);
    await renderWork(db);
    await fireEvent.press((await screen.findAllByText("Add shift"))[0]!);
    await fireEvent.changeText(screen.getByLabelText(/^Hourly rate/), "11");
    db.failNext("Failed to fetch");
    await act(async () => {
      await fireEvent.press(screen.getAllByText("Add shift").at(-1)!);
    });
    expect(await screen.findByText("Couldn't save your shift. Check your connection and try again.")).toBeTruthy();
  });

  it("edits a shift from its details", async () => {
    const db = fakeDb([row({ id: "e1", date: addDaysISO(today, 1), employer: "Bistro" })]);
    await renderWork(db);
    await fireEvent.press(await screen.findByLabelText(/Bistro, 09:00–17:00\. View details/));
    await fireEvent.press(await screen.findByText("Edit shift"));
    expect(await screen.findByText("Save changes")).toBeTruthy();
    // The phone's time picker opens in place; choosing 18:00 sets the end.
    await fireEvent.press(screen.getByLabelText(/^End: 17:00/));
    await act(async () => {
      screen.getByTestId("date-time-picker").props.onValueChange({ type: "set" }, new Date(2000, 0, 1, 18, 0));
    });
    await fireEvent.press(screen.getByText("Done"));
    expect(screen.getByLabelText(/^End: 18:00/)).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByText("Save changes"));
    });
    await waitFor(() => expect(db.calls.find((c) => c.op === "update")).toBeTruthy());
    expect(db.calls.find((c) => c.op === "update")).toMatchObject({ id: "e1", arg: { end_time: "18:00", hours: 9 } });
  });

  it("opens the form when Home asks for it", async () => {
    mockParams.add = "123";
    await renderWork(fakeDb([row({ date: addDaysISO(today, 1) })]));
    expect(await screen.findByText("This shift pays")).toBeTruthy();
    expect(screen.getAllByLabelText("£100.00").length).toBeGreaterThan(1); // the row behind and the estimate
  });

  it("opens on unpaid shifts when asked from Home, Zero or Money", async () => {
    mockParams.filter = "unpaid";
    mockParams.at = "1";
    await renderWork(fakeDb([row({ date: addDaysISO(today, 2), employer: "Bistro" }), row({ date: addDaysISO(today, -2), employer: "Cafe" })]));
    expect(await screen.findByText("Cafe")).toBeTruthy();
    expect(screen.queryByText("Bistro")).toBeNull();
    expect(screen.getByRole("radio", { name: "Unpaid" })).toBeChecked();
  });
});
