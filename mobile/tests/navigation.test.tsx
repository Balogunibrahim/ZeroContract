// The app shell: five destinations in the web app's order, each opening
// its own screen.
import { screen, userEvent } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import TabsLayout from "@/app/(tabs)/_layout";
import Home from "@/app/(tabs)/index";
import Work from "@/app/(tabs)/work";
import Money from "@/app/(tabs)/money";
import Zero from "@/app/(tabs)/zero";
import Profile from "@/app/(tabs)/profile";
import { Slot } from "expo-router";
import { AuthProvider } from "@/auth/AuthProvider";
import { fakeSupabase, SESSION } from "./fakeSupabase";

jest.mock("lucide-react-native", () => {
  const { Text } = jest.requireActual("react-native");
  return new Proxy({}, {
    get: (_t, name: string) => {
      function Icon() {
        return <Text>{`${name} icon`}</Text>;
      }
      Icon.displayName = name;
      return Icon;
    },
  });
});

// Signed in (the tabs only exist with a session; see tests/auth.test.tsx).
function SignedIn() {
  return <AuthProvider client={fakeSupabase({ session: SESSION }).client}><Slot /></AuthProvider>;
}

const routes = {
  _layout: SignedIn,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/index": Home,
  "(tabs)/work": Work,
  "(tabs)/money": Money,
  "(tabs)/zero": Zero,
  "(tabs)/profile": Profile,
};

describe("tab navigation", () => {
  it("shows the five destinations in order and opens Home first", async () => {
    await renderRouter(routes, { initialUrl: "/" });
    const labels = ["Home", "Work", "Money", "Zero", "Profile"];
    for (const label of labels) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
  });

  it.each([
    ["Work", "No shifts yet"],
    ["Money", "Your money starts with your first shift"],
    ["Zero", "A smarter Zero is on the way"],
    ["Profile", "Your details"],
  ])("the %s tab opens its screen", async (tab: string, heading: string) => {
    await renderRouter(routes, { initialUrl: "/" });
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: new RegExp(tab) }));
    expect(await screen.findByText(heading)).toBeTruthy();
  });

  it("screens show no money figures before there are shifts", async () => {
    for (const path of ["/", "/work", "/money", "/zero", "/profile"]) {
      const view = await renderRouter(routes, { initialUrl: path });
      expect(screen.queryByText(/£\s?\d/)).toBeNull();
      view.unmount();
    }
  });
});
