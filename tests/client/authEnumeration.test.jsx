// @vitest-environment happy-dom
// Audit S2: auth screens must not reveal whether an email has an account.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError, AuthWeakPasswordError, AuthRetryableFetchError } from "@supabase/auth-js";
import { AUTH_MESSAGES, passwordUpdateMessage, signupErrorMessage } from "../../src/lib/authErrors.js";

const rpc = vi.fn(async () => ({ data: true, error: null }));
const signIn = vi.fn();
const reset = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {}, rpc: (...a) => rpc(...a) } }));
vi.mock("../../src/services/authService", () => ({
  signUpWithEmail: async () => ({ data: { user: null, session: null }, error: null }),
  signInWithEmail: (...a) => signIn(...a),
  signInWithProvider: async () => ({ error: null }),
  sendPasswordReset: (...a) => reset(...a),
}));
vi.mock("../../src/services/profileService", () => ({ createProfile: vi.fn(), profileFieldsFromUser: (_u, f) => f }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { rpc.mockClear(); signIn.mockReset(); reset.mockReset(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const setValue = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
const submit = async () => {
  await act(async () => { host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const alertText = () => host.querySelector('[role="alert"]')?.textContent ?? "";

async function login(email) {
  const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
  await act(async () => root.render(<AuthScreen onShowPrivacy={() => {}} />));
  await setValue(host.querySelector('[aria-label="Email"]'), email);
  await setValue(host.querySelector('[aria-label="Password"]'), "wrong-password");
  await submit();
}

describe("S2: log in", () => {
  const invalid = () => new AuthApiError("Invalid login credentials", 400, "invalid_credentials");

  it("shows the same neutral message for a registered and an unknown email", async () => {
    signIn.mockResolvedValue({ data: {}, error: invalid() });
    await login("registered@example.com");
    const registered = alertText();
    act(() => root.unmount()); root = createRoot(host);
    await login("nobody@example.com");
    expect(registered).toBe(AUTH_MESSAGES.loginInvalid);
    expect(alertText()).toBe(registered);
  });

  it("names the Forgot password link instead of saying where it is", () => {
    expect(AUTH_MESSAGES.loginInvalid).toContain("Forgot password");
    expect(AUTH_MESSAGES.loginInvalid).not.toMatch(/\b(below|above)\b/);
  });

  it("never asks the database whether the email exists", async () => {
    signIn.mockResolvedValue({ data: {}, error: invalid() });
    await login("registered@example.com");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stays on log in rather than sending unknown emails to sign up", async () => {
    signIn.mockResolvedValue({ data: {}, error: invalid() });
    await login("nobody@example.com");
    expect(host.textContent).toContain("Welcome back");
    expect(host.textContent).not.toMatch(/couldn't find an account|password isn't right/i);
  });

  it("keeps the unconfirmed email message (Supabase only sends it after a correct password)", async () => {
    signIn.mockResolvedValue({ data: {}, error: new AuthApiError("Email not confirmed", 400, "email_not_confirmed") });
    await login("me@example.com");
    expect(alertText()).toMatch(/haven't confirmed your email/);
  });
});

describe("S2: password reset", () => {
  it("says the same thing whether or not the email has an account", async () => {
    reset.mockResolvedValue({ data: {}, error: null });
    const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
    await act(async () => root.render(<AuthScreen onShowPrivacy={() => {}} />));
    const forgot = [...host.querySelectorAll("button")].find((b) => b.textContent.includes("Forgot password"));
    await act(async () => { forgot.click(); });
    await setValue(host.querySelector('input[type="email"]'), "anyone@example.com");
    await submit();
    expect(host.textContent).toContain("If that email has an account, a reset link is on its way.");
  });
});

describe("password update and breached passwords (S1 ready)", () => {
  it("maps a breached password rejection to a clear message", () => {
    const pwned = new AuthWeakPasswordError("Password is known to be weak and easy to guess, please choose a different one.", 422, ["pwned"]);
    expect(passwordUpdateMessage(pwned)).toBe(AUTH_MESSAGES.pwnedPassword);
    expect(signupErrorMessage(pwned)).toBe(AUTH_MESSAGES.pwnedPassword);
  });

  it("keeps the length message for a short password", () => {
    expect(passwordUpdateMessage(new AuthWeakPasswordError("Password should be at least 8 characters.", 422, ["length"]))).toBe(AUTH_MESSAGES.weakPassword);
  });

  it("never shows {} or internals when the update fails", () => {
    for (const e of [new AuthRetryableFetchError("{}", 500), {}, null, { message: "Database error updating user" }]) {
      const m = passwordUpdateMessage(e);
      expect(m).not.toMatch(/\{\}|object Object|database/i);
      expect(m.length).toBeGreaterThan(10);
    }
    expect(passwordUpdateMessage(new AuthRetryableFetchError("Failed to fetch", 0))).toMatch(/connection/);
  });
});
