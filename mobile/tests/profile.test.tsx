// Profile (Phase 5): details and preferences saved the web way, Zero+ shown
// as status only (D2), and the account actions guarded as on the web.
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AuthProvider } from "@/auth/AuthProvider";
import { DataProvider } from "@/data/DataProvider";
import { fakeSupabase, SESSION } from "./fakeSupabase";
import { renderUi } from "./render";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ ...jest.requireActual("expo-router"), useRouter: () => ({ push: mockPush, navigate: jest.fn(), back: jest.fn() }) }));

// eslint-disable-next-line import/first
import ProfileScreen from "@/app/(tabs)/profile";
// eslint-disable-next-line import/first
import AccountScreen from "@/app/(tabs)/account";

type Row = Record<string, unknown>;

function setup(profile: Row, { deleteResult = { data: { deleted: true }, error: null } as { data: unknown; error: unknown } } = {}) {
  const fake = fakeSupabase({ session: SESSION });
  let current = { ...profile };
  const db: { op: string; arg: unknown }[] = [];
  const from = (table: string) => {
    let patch: Row | null = null;
    const q = {
      select: () => q,
      eq: () => q,
      order: () => Promise.resolve({ data: [], error: null }),
      update: (arg: Row) => {
        patch = arg;
        db.push({ op: "update", arg });
        return q;
      },
      maybeSingle: () => {
        if (patch) current = { ...current, ...patch };
        return Promise.resolve({ data: table === "profiles" ? current : null, error: null });
      },
    };
    return q;
  };
  const rpc = jest.fn(async (_n: string, args: { p_patch: Row }) => {
    db.push({ op: "rpc", arg: args.p_patch });
    current = { ...current, settings: { ...(current.settings as Row), ...args.p_patch } };
    return { data: [current], error: null };
  });
  const invoke = jest.fn(async () => deleteResult);
  const client = { ...(fake.client as object), from, rpc, functions: { invoke } } as never;
  return { fake, client, db, invoke };
}

async function renderProfile(s: ReturnType<typeof setup>, Screen = ProfileScreen) {
  await renderUi(
    <AuthProvider client={s.client}>
      <DataProvider supabase={s.client} user={SESSION.user as never}>
        <Screen />
      </DataProvider>
    </AuthProvider>,
  );
  await act(async () => {});
}
const renderAccount = (s: ReturnType<typeof setup>) => renderProfile(s, AccountScreen);

const base = { id: "user-1", first_name: "Ada", last_name: "Lovelace", tax_region: "scotland", settings: {} };

describe("Profile", () => {
  it("shows who is signed in", async () => {
    await renderProfile(setup(base));
    expect(await screen.findByText("Ada Lovelace")).toBeTruthy();
    expect(screen.getByText("ada@example.com")).toBeTruthy();
  });

  it("saves details as profile columns", async () => {
    const s = setup(base);
    await renderProfile(s);
    await fireEvent.press(await screen.findByText("Your details"));
    await fireEvent.changeText(screen.getByLabelText(/^Profession/), "Chef");
    await act(async () => {
      await fireEvent.press(screen.getByText("Save"));
    });
    await waitFor(() => expect(s.db).toContainEqual({ op: "update", arg: { first_name: "Ada", last_name: "Lovelace", profession: "Chef" } }));
    expect(await screen.findByText("Chef")).toBeTruthy();
  });

  it("saves preferences as a settings patch", async () => {
    const s = setup(base);
    await renderProfile(s);
    await fireEvent.press(await screen.findByText("Preferences"));
    await fireEvent.press(screen.getByRole("radio", { name: "Dark" }));
    await act(async () => {
      await fireEvent.press(screen.getByText("Save"));
    });
    await waitFor(() => expect(s.db.some((c) => c.op === "rpc")).toBe(true));
    expect(s.db.find((c) => c.op === "rpc")!.arg).toEqual({ theme: "dark", currency: "GBP", weekStart: "Mon" });
    expect(s.db.some((c) => c.op === "update")).toBe(false);
  });

  it("saves tax details as columns plus a settings patch", async () => {
    const s = setup(base);
    await renderProfile(s);
    await fireEvent.press(await screen.findByText("Tax details"));
    await fireEvent.press(screen.getByRole("radio", { name: "Plan 4 (Scotland)" }));
    await act(async () => {
      await fireEvent.press(screen.getByText("Save"));
    });
    await waitFor(() => expect(s.db.some((c) => c.op === "rpc")).toBe(true));
    expect(s.db.find((c) => c.op === "rpc")!.arg).toMatchObject({ studentLoan: "plan4", employment: "employed" });
    expect(s.db.find((c) => c.op === "update")!.arg).toEqual({ tax_region: "scotland", other_income: 0 });
  });

  it("keeps sign out everywhere and delete account off the main screen", async () => {
    await renderProfile(setup(base));
    expect(await screen.findByText("Account and data")).toBeTruthy();
    expect(screen.queryByText("Delete account")).toBeNull();
    expect(screen.queryByText("Sign out everywhere")).toBeNull();
  });

  it("shows Zero+ as status only, with no price or upgrade", async () => {
    await renderProfile(setup({ ...base, settings: { zeroPlus: true } }));
    expect(await screen.findByText("Zero+ is active")).toBeTruthy();
    expect(screen.queryByText(/£\s?\d|upgrade|Go Zero\+|per month/i)).toBeNull();
  });

  it("signs out everywhere only after confirming", async () => {
    const s = setup(base);
    await renderAccount(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Sign out everywhere" }));
    expect(s.fake.called("signOut")).toHaveLength(0);
    await act(async () => {
      await fireEvent.press(screen.getAllByText("Sign out everywhere").at(-1)!);
    });
    expect(s.fake.called("signOut")[0]!.args[0]).toEqual({ scope: "global" });
  });

  it("deletes the account only after the typed confirmation, then signs out", async () => {
    const s = setup(base);
    await renderAccount(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Delete account" }));
    await fireEvent.press(screen.getByText("Continue"));
    const del = screen.getByRole("button", { name: "Delete account permanently" });
    expect(del).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(/^Type DELETE/), "delete");
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: "Delete account permanently" }));
    });
    expect(s.invoke).toHaveBeenCalledWith("delete-account", { body: { confirm: true } });
    await waitFor(() => expect(s.fake.called("signOut")[0]!.args[0]).toEqual({ scope: "local" }));
  });

  it("keeps the account and explains when deletion fails", async () => {
    const s = setup(base, { deleteResult: { data: null, error: { name: "FunctionsFetchError" } } });
    await renderAccount(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Delete account" }));
    await fireEvent.press(screen.getByText("Continue"));
    await fireEvent.changeText(screen.getByLabelText(/^Type DELETE/), "DELETE");
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: "Delete account permanently" }));
    });
    expect(await screen.findByText("Couldn't reach Zero Contract. Check your connection and try again.")).toBeTruthy();
    expect(s.fake.called("signOut")).toHaveLength(0);
  });
});
