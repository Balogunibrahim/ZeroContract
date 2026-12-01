// Authentication through the real routes, guards and screens, against a
// fake Supabase client (no network, no real accounts).
import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { AuthProvider } from "@/auth/AuthProvider";
import { RootStack } from "@/app/_layout";
import TabsLayout from "@/app/(tabs)/_layout";
import Home from "@/app/(tabs)/index";
import Work from "@/app/(tabs)/work";
import Money from "@/app/(tabs)/money";
import Zero from "@/app/(tabs)/zero";
import Profile from "@/app/(tabs)/profile";
import AuthGroup from "@/app/(auth)/_layout";
import SignIn from "@/app/(auth)/sign-in";
import SignUp from "@/app/(auth)/sign-up";
import Forgot from "@/app/(auth)/forgot-password";
import CheckEmail from "@/app/(auth)/check-email";
import Callback from "@/app/auth-callback";
import Reset from "@/app/reset-password";
import Privacy from "@/app/privacy";
import { AUTH_MESSAGES } from "@/shared";
import { LINK_MESSAGES, RESET_REQUEST } from "@/auth/messages";
import { fakeSupabase, SESSION } from "./fakeSupabase";

jest.mock("lucide-react-native", () => {
  const { Text } = jest.requireActual("react-native");
  return new Proxy({}, {
    get: (_t, name: string) => {
      function Icon() { return <Text>{`${name} icon`}</Text>; }
      Icon.displayName = name;
      return Icon;
    },
  });
});
jest.mock("@/shared", () => ({ ...jest.requireActual("@/shared"), RESEND_COOLDOWN: 2 }));
jest.mock("expo-splash-screen", () => ({ preventAutoHideAsync: jest.fn(async () => {}), hideAsync: jest.fn(async () => {}) }));

afterEach(() => jest.restoreAllMocks());

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

async function start(url: string, fake = fakeSupabase()) {
  function Root() {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider scheme="light">
          <AuthProvider client={fake.client}>
            <RootStack />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }
  await renderRouter(
    {
      _layout: Root,
      "(tabs)/_layout": TabsLayout,
      "(tabs)/index": Home,
      "(tabs)/work": Work,
      "(tabs)/money": Money,
      "(tabs)/zero": Zero,
      "(tabs)/profile": Profile,
      "(auth)/_layout": AuthGroup,
      "(auth)/sign-in": SignIn,
      "(auth)/sign-up": SignUp,
      "(auth)/forgot-password": Forgot,
      "(auth)/check-email": CheckEmail,
      "auth-callback": Callback,
      "reset-password": Reset,
      privacy: Privacy,
    },
    { initialUrl: url },
  );
  await act(async () => {});
  return fake;
}

const type = async (label: string | RegExp, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = async (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));

describe("session and routes", () => {
  it("signed out: the app opens on log in, never on Home", async () => {
    await start("/");
    expect(await screen.findByRole("header", { name: "Welcome back" })).toBeTruthy();
    expect(screen.queryByText("Add your first shift")).toBeNull();
  });

  it("a saved session opens the app straight away (restored after a restart)", async () => {
    await start("/", fakeSupabase({ session: SESSION }));
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
    expect(screen.queryByText("Welcome back")).toBeNull();
  });

  it("shows nothing until the saved session has been read (no log in flash)", async () => {
    const fake = fakeSupabase({ session: SESSION, initialDelay: true });
    await start("/", fake);
    expect(screen.queryByText("Welcome back")).toBeNull();
    expect(screen.queryByText("Add your first shift")).toBeNull();
    await act(async () => fake.releaseInitial());
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
  });

  it("a signed in user can't open the log in screen", async () => {
    await start("/sign-in", fakeSupabase({ session: SESSION }));
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
  });

  it("log out returns to log in", async () => {
    const fake = await start("/profile", fakeSupabase({ session: SESSION }));
    await fireEvent.press(await screen.findByRole("button", { name: "Sign out of this device" }));
    expect(await screen.findByRole("header", { name: "Welcome back" })).toBeTruthy();
    expect(fake.called("signOut")[0]!.args[0]).toEqual({ scope: "local" });
  });

  it("the privacy policy opens while signed out", async () => {
    await start("/sign-in");
    await press("Privacy Policy");
    expect(await screen.findByRole("header", { name: "Who we are" })).toBeTruthy();
  });
});

describe("log in", () => {
  it("success opens the app", async () => {
    const fake = await start("/sign-in");
    await type("Email", " ada@example.com ");
    await type("Password", "correct-horse");
    await press("Log in");
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
    expect(fake.called("signInWithPassword")[0]!.args[0]).toEqual({ email: "ada@example.com", password: "correct-horse" });
  });

  it.each([
    ["Invalid login credentials", AUTH_MESSAGES.loginInvalid],
    ["Email not confirmed", "You haven't confirmed your email yet. Check your inbox for a confirmation link."],
    ["{}", AUTH_MESSAGES.loginFailed],
  ])("Supabase %j shows the web message", async (raw, shown) => {
    const fake = fakeSupabase();
    fake.results.signInWithPassword = { data: { session: null }, error: { message: raw, status: raw === "{}" ? 500 : 400 } };
    await start("/sign-in", fake);
    await type("Email", "ada@example.com");
    await type("Password", "x");
    await press("Log in");
    expect(await screen.findByText(shown)).toBeTruthy();
  });

  it("a network failure shows the connection message, not a raw error", async () => {
    const fake = fakeSupabase();
    fake.results.signInWithPassword = new TypeError("Network request failed");
    await start("/sign-in", fake);
    await type("Email", "ada@example.com");
    await type("Password", "x");
    await press("Log in");
    expect(await screen.findByText(AUTH_MESSAGES.loginNetwork)).toBeTruthy();
  });
});

describe("create account", () => {
  async function fill() {
    await type("First name", "  Ada ");
    await type("Email", "ada@example.com");
    await type(/^Password/, "long-enough-1");
    await type(/^Confirm password/, "long-enough-1");
  }

  it("needs every field and the privacy consent, with the web messages", async () => {
    const fake = await start("/sign-up");
    await press("Create account");
    for (const m of ["Enter your first name.", "Enter your email address.", AUTH_MESSAGES.weakPassword, "Enter your password again.", "You need to accept the privacy policy to create an account."]) {
      expect(await screen.findByText(m)).toBeTruthy();
    }
    expect(fake.called("signUp")).toHaveLength(0);
  });

  it("sends the same metadata as the web app, with the email link back to the app", async () => {
    const fake = await start("/sign-up");
    await fill();
    await fireEvent.press(screen.getByRole("checkbox", { name: "I've read and accept the Privacy Policy" }));
    await press("Create account");
    expect(await screen.findByRole("header", { name: "Check your email" })).toBeTruthy();
    const args = fake.called("signUp")[0]!.args[0] as { email: string; options: { data: Record<string, unknown>; emailRedirectTo: string } };
    expect(args.email).toBe("ada@example.com");
    expect(args.options.data).toEqual({ first_name: "Ada", tax_region: "rest_of_uk", privacy_consent: true, privacy_policy_version: "2026-10" });
    expect(args.options.emailRedirectTo).toMatch(/auth-callback\?flow=signup$/);
    expect(screen.getByText(/If ada@example\.com can be used for a new account/)).toBeTruthy();
  });

  it("a server failure never shows the raw error", async () => {
    const fake = fakeSupabase();
    fake.results.signUp = { data: null, error: { message: "{}", status: 500 } };
    await start("/sign-up", fake);
    await fill();
    await fireEvent.press(screen.getByRole("checkbox", { name: "I've read and accept the Privacy Policy" }));
    await press("Create account");
    expect(await screen.findByText(AUTH_MESSAGES.signupFailed)).toBeTruthy();
  });
});

describe("check your email", () => {
  it("resend waits for the cooldown, then sends with the app link", async () => {
    // RESEND_COOLDOWN is 60s in the app (shared with the web); 2s in this file.
    // renderRouter runs on Jest fake timers, so time is advanced by hand.
    const fake = await start("/check-email?email=ada%40example.com");
    expect(screen.getByRole("button", { name: "Resend email in 2s" })).toBeDisabled();
    for (let i = 0; i < 3; i++) await act(async () => { jest.advanceTimersByTime(1000); });
    await press("Resend email");
    expect(await screen.findByText("If a sign up is waiting for confirmation, we've sent another link.")).toBeTruthy();
    expect(fake.called("resend")).toHaveLength(1);
    expect(fake.called("resend")[0]!.args[0]).toMatchObject({ type: "signup", email: "ada@example.com", options: { emailRedirectTo: expect.stringMatching(/auth-callback\?flow=signup$/) } });
    expect(screen.getByRole("button", { name: "Resend email in 2s" })).toBeDisabled(); // waits again
  }, 15000);

  it("a rate limited resend says to wait", async () => {
    const fake = fakeSupabase();
    fake.results.resend = { data: null, error: { status: 429, code: "over_email_send_rate_limit", message: "rate limit" } };
    await start("/check-email?email=ada%40example.com", fake);
    for (let i = 0; i < 3; i++) await act(async () => { jest.advanceTimersByTime(1000); });
    await press("Resend email");
    expect(await screen.findByText("Too many emails requested. Please wait a few minutes, then try again.")).toBeTruthy();
  }, 15000);
});

describe("password reset", () => {
  it("asks Supabase for a link that comes back to the app, with a neutral answer", async () => {
    const fake = await start("/forgot-password");
    await type("Email", "ada@example.com");
    await press("Send reset link");
    expect(await screen.findByText(RESET_REQUEST.sent)).toBeTruthy();
    const [email, options] = fake.called("resetPasswordForEmail")[0]!.args as [string, { redirectTo: string }];
    expect(email).toBe("ada@example.com");
    expect(options.redirectTo).toMatch(/auth-callback\?flow=recovery$/);
  });

  it("a reset link opens the new password screen, not the app", async () => {
    const fake = await start("/auth-callback?flow=recovery&code=one-time");
    expect(await screen.findByRole("header", { name: "Set a new password" })).toBeTruthy();
    expect(screen.queryByText("Add your first shift")).toBeNull();
    expect(fake.called("exchangeCodeForSession")).toHaveLength(1);
  });

  it("new password: web rules, then into the app", async () => {
    const fake = await start("/auth-callback?flow=recovery&code=one-time");
    await screen.findByRole("header", { name: "Set a new password" });
    await type("New password", "short");
    await type("Confirm new password", "short");
    await press("Set new password");
    expect(await screen.findByText("Password must be at least 8 characters.")).toBeTruthy();
    await type("New password", "long-enough-1");
    await type("Confirm new password", "long-enough-2");
    await press("Set new password");
    expect(await screen.findByText("Passwords don't match.")).toBeTruthy();
    await type("Confirm new password", "long-enough-1");
    await press("Set new password");
    expect(await screen.findByText("Password updated.")).toBeTruthy();
    expect(fake.called("updateUser")[0]!.args[0]).toEqual({ password: "long-enough-1" });
    await press("Go to your ledger");
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
  });

  it("reusing the old password gets the web message", async () => {
    const fake = fakeSupabase();
    fake.results.updateUser = { data: null, error: { message: "New password should be different from the old password.", code: "same_password", status: 422 } };
    await start("/auth-callback?flow=recovery&code=one-time", fake);
    await screen.findByRole("header", { name: "Set a new password" });
    await type("New password", "long-enough-1");
    await type("Confirm new password", "long-enough-1");
    await press("Set new password");
    expect(await screen.findByText("Choose a password you haven't used for this account before.")).toBeTruthy();
  });

  it("an expired recovery session explains and leads back to log in", async () => {
    const fake = fakeSupabase();
    fake.results.updateUser = { data: null, error: { name: "AuthSessionMissingError", message: "Auth session missing!" } };
    await start("/auth-callback?flow=recovery&code=one-time", fake);
    await screen.findByRole("header", { name: "Set a new password" });
    await type("New password", "long-enough-1");
    await type("Confirm new password", "long-enough-1");
    await press("Set new password");
    expect(await screen.findByText(AUTH_MESSAGES.resetLinkExpired)).toBeTruthy();
    await press("Back to log in");
    expect(await screen.findByRole("header", { name: "Welcome back" })).toBeTruthy();
  });
});

describe("email links", () => {
  it("a confirmation link signs in on this phone", async () => {
    const fake = await start("/auth-callback?flow=signup&code=one-time");
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
    expect(fake.called("exchangeCodeForSession")[0]!.args[0]).toBe("one-time");
  });

  it("an expired link explains what to do", async () => {
    await start("/auth-callback?flow=signup&error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    expect(await screen.findByText(LINK_MESSAGES.confirmExpired)).toBeTruthy();
  });

  it("an expired reset link offers a new one", async () => {
    await start("/auth-callback?flow=recovery&error=access_denied&error_code=otp_expired");
    expect(await screen.findByText(LINK_MESSAGES.resetExpired)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Get a new reset link" })).toBeTruthy();
  });

  it("a confirmation opened where it can't finish says the email is confirmed", async () => {
    const fake = fakeSupabase();
    fake.results.exchangeCodeForSession = { data: { session: null }, error: { message: "invalid flow state, no valid flow state found", status: 404 } };
    await start("/auth-callback?flow=signup&code=one-time", fake);
    expect(await screen.findByText(LINK_MESSAGES.confirmedLogIn)).toBeTruthy();
  });

  it("a reset link that can't finish doesn't leave the user half signed in", async () => {
    const fake = fakeSupabase();
    fake.results.exchangeCodeForSession = { data: { session: null }, error: { message: "invalid flow state", status: 404 } };
    await start("/auth-callback?flow=recovery&code=one-time", fake);
    expect(await screen.findByText(LINK_MESSAGES.resetOtherDevice)).toBeTruthy();
    await press("Back to log in");
    expect(await screen.findByRole("header", { name: "Welcome back" })).toBeTruthy();
  });
});

describe("races and announcements", () => {
  it("a link that opens the app while the saved session is still loading is handled once it loads", async () => {
    const fake = fakeSupabase({ initialDelay: true });
    await start("/auth-callback?flow=signup&code=one-time", fake);
    expect(fake.called("exchangeCodeForSession")).toHaveLength(0);
    await act(async () => fake.releaseInitial());
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
    expect(fake.called("exchangeCodeForSession")).toHaveLength(1);
  });

  it("a signed in user who opens a reset link gets the reset screen for the linked account", async () => {
    const fake = await start("/auth-callback?flow=recovery&code=one-time", fakeSupabase({ session: SESSION }));
    expect(await screen.findByRole("header", { name: "Set a new password" })).toBeTruthy();
    expect(fake.called("exchangeCodeForSession")).toHaveLength(1);
  });

  it("if that reset link fails, the signed in user is back in the app, not stuck", async () => {
    const fake = fakeSupabase({ session: SESSION });
    fake.results.exchangeCodeForSession = { data: { session: null }, error: { message: "invalid flow state", status: 404 } };
    await start("/auth-callback?flow=recovery&code=one-time", fake);
    expect(await screen.findByText(LINK_MESSAGES.resetOtherDevice)).toBeTruthy();
    await press("Back to the app");
    expect(await screen.findByText("Add your first shift")).toBeTruthy();
  });

  it("the link screen opened with nothing to finish doesn't spin forever", async () => {
    await start("/auth-callback");
    expect(screen.getByLabelText("Checking your link")).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(3100); });
    expect(await screen.findByRole("header", { name: "Welcome back" })).toBeTruthy();
  });

  it("VoiceOver hears a log in error", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announce.mockClear();
    const fake = fakeSupabase();
    fake.results.signInWithPassword = { data: { session: null }, error: { message: "Invalid login credentials", status: 400 } };
    await start("/sign-in", fake);
    await type("Email", "ada@example.com");
    await type("Password", "x");
    await press("Log in");
    await screen.findByText(AUTH_MESSAGES.loginInvalid);
    expect(announce).toHaveBeenCalledWith(AUTH_MESSAGES.loginInvalid);
  });

  it("several sign up errors are spoken together, last", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announce.mockClear();
    await start("/sign-up");
    await press("Create account");
    await screen.findByText("Enter your first name.");
    const last = announce.mock.calls.at(-1)?.[0] as string;
    expect(last).toMatch(/^5 things to fix\. Enter your first name\./);
    expect(last).toContain("You need to accept the privacy policy to create an account.");
  });
});

// Last on purpose: a request that never answers leaves a pending promise
// behind, which would disturb later tests in this file.
describe("password update timeout", () => {
  it("a password update that never answers times out with the web message", async () => {
    const fake = fakeSupabase();
    fake.results.updateUser = () => new Promise(() => {});
    await start("/auth-callback?flow=recovery&code=one-time", fake);
    await screen.findByRole("header", { name: "Set a new password" });
    await type("New password", "long-enough-1");
    await type("Confirm new password", "long-enough-1");
    // The press settles only once the 20s timeout fires, so advance before awaiting it.
    const pressing = fireEvent.press(screen.getByRole("button", { name: "Set new password" }));
    await act(async () => { jest.advanceTimersByTime(20000); });
    await pressing;
    expect(await screen.findByText(AUTH_MESSAGES.passwordUpdateTimeout)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set new password" })).toBeEnabled();
  });
});
