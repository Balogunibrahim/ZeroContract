// @vitest-environment happy-dom
// PR 1 of the sign in redesign: shared layout, login usability, social
// buttons hidden. Presentation only: the auth calls and messages must be
// exactly what they were (authEnumeration and passwordReset tests cover the
// rest of the behaviour).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/auth-js";
import { AUTH_MESSAGES } from "../../src/lib/authErrors.js";

const signIn = vi.fn();
const reset = vi.fn();
const oauth = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {} } }));
vi.mock("../../src/services/authService", () => ({
  signUpWithEmail: async () => ({ data: { user: null, session: null }, error: null }),
  signInWithEmail: (...a) => signIn(...a),
  signInWithProvider: (...a) => oauth(...a),
  sendPasswordReset: (...a) => reset(...a),
  updatePassword: vi.fn(),
}));
vi.mock("../../src/services/profileService", () => ({ createProfile: vi.fn(), profileFieldsFromUser: (_u, f) => f }));
const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
const { default: ResetPassword } = await import("../../src/components/ResetPassword.jsx");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { signIn.mockReset(); reset.mockReset(); oauth.mockReset(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const setValue = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const submit = async () => { await act(async () => { host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); }); await flush(); };
const q = (sel) => host.querySelector(sel);
const byText = (text) => [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const alertText = () => q('[role="alert"]')?.textContent ?? "";
const render = (props = {}) => act(async () => root.render(<AuthScreen onShowPrivacy={() => {}} {...props} />));
async function fillLogin(email = "a@example.com", pw = "secret-pass") {
  await setValue(q('[aria-label="Email"]'), email);
  await setValue(q('[aria-label="Password"]'), pw);
}

describe("login layout", () => {
  it("labels are linked to their inputs and inputs use the 16px shared style", async () => {
    await render();
    for (const name of ["Email", "Password"]) {
      const input = q(`[aria-label="${name}"]`);
      expect(input.className).toMatch(/\bzc-input\b/);
      expect(q(`label[for="${input.id}"]`)?.textContent).toBe(name);
    }
    expect(q('[aria-label="Email"]').getAttribute("autocomplete")).toBe("email");
    expect(q('[aria-label="Password"]').getAttribute("autocomplete")).toBe("current-password");
  });

  it("the shared input style is 16px, so iPhone Safari doesn't zoom", () => {
    const css = readFileSync(resolve("src/styles/ui.css"), "utf8");
    expect(css).toMatch(/\.zc-input \{[^}]*font-size: var\(--zc-text-body\)/);
    expect(readFileSync(resolve("src/styles/tokens.css"), "utf8")).toMatch(/--zc-text-body: 1rem;/);
  });

  it("the page scrolls, not the card (no inner scroll box for the keyboard to trap)", () => {
    const css = readFileSync(resolve("src/styles/ui.css"), "utf8");
    const card = css.match(/\.zc-auth__card \{[^}]*\}/)[0];
    expect(card).not.toMatch(/max-height|overflow-y/);
  });

  it("show/hide reveals the password and back, with a pressed state", async () => {
    await render();
    const input = q('[aria-label="Password"]');
    const toggle = q('button[aria-label="Show password"]');
    expect(input.type).toBe("password");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    await act(async () => { toggle.click(); });
    expect(input.type).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await act(async () => { toggle.click(); });
    expect(input.type).toBe("password");
  });

  it("the toggle never submits the form", async () => {
    await render();
    await act(async () => { q('button[aria-label="Show password"]').click(); });
    expect(signIn).not.toHaveBeenCalled();
    expect(q('button[aria-label="Show password"]').type).toBe("button");
  });

  it("Forgot password sits directly under the password field and opens the reset form", async () => {
    await render();
    const field = q('[aria-label="Password"]').closest(".zc-field");
    expect(field.nextElementSibling.querySelector("button").textContent).toBe("Forgot password?");
    await act(async () => { byText("Forgot password?").click(); });
    expect(q("h1").textContent).toBe("Reset password");
  });

  it("Google and Apple buttons are hidden; the provider service is untouched", async () => {
    await render();
    expect(q('[aria-label="Continue with Google"]')).toBeNull();
    expect(q('[aria-label="Continue with Apple"]')).toBeNull();
    expect(host.textContent).not.toMatch(/or continue with/i);
    await act(async () => { byText("Create an account").click(); });
    expect(q('[aria-label="Continue with Google"]')).toBeNull();
    expect(host.textContent).not.toMatch(/Google or Apple/);
    expect(readFileSync(resolve("src/services/authService.js"), "utf8")).toMatch(/export function signInWithProvider/);
  });

  it("links to sign up and the privacy policy stay", async () => {
    await render();
    expect(byText("Create an account")).toBeTruthy();
    expect(byText("Privacy Policy")).toBeTruthy();
  });
});

describe("login behaviour is unchanged", () => {
  it("sends the typed email and password once", async () => {
    signIn.mockResolvedValue({ data: {}, error: null });
    await render();
    await fillLogin("me@example.com", "pw-123456");
    await submit();
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn.mock.calls[0].slice(1)).toEqual(["me@example.com", "pw-123456"]);
  });

  it("shows Logging in… and blocks the button while waiting, then resets", async () => {
    let resolve;
    signIn.mockReturnValue(new Promise((r) => { resolve = r; }));
    await render();
    await fillLogin();
    await submit();
    const btn = [...host.querySelectorAll('button[type="submit"]')][0];
    expect(btn.textContent).toBe("Logging in…");
    expect(btn.disabled).toBe(true);
    await act(async () => { resolve({ data: {}, error: new AuthApiError("Invalid login credentials", 400, "invalid_credentials") }); });
    await flush();
    expect(btn.textContent).toBe("Log in");
    expect(btn.disabled).toBe(false);
  });

  it.each([
    ["wrong password or unknown email", new AuthApiError("Invalid login credentials", 400, "invalid_credentials"), AUTH_MESSAGES.loginInvalid],
    ["email not confirmed", new AuthApiError("Email not confirmed", 400, "email_not_confirmed"), "You haven't confirmed your email yet. Check your inbox for a confirmation link."],
    ["network", new AuthRetryableFetchError("Failed to fetch", 0), AUTH_MESSAGES.loginNetwork],
  ])("%s: same message as before", async (_n, error, message) => {
    signIn.mockResolvedValue({ data: {}, error });
    await render();
    await fillLogin();
    await submit();
    expect(alertText()).toBe(message);
  });
});

describe("other screens keep their wording and logic", () => {
  it("forgot password: same neutral reply, same redirect path", async () => {
    reset.mockResolvedValue({ error: null });
    await render();
    await act(async () => { byText("Forgot password?").click(); });
    await setValue(q('[aria-label="Email"]'), "x@example.com");
    await submit();
    expect(reset.mock.calls[0][1]).toBe("x@example.com");
    expect(reset.mock.calls[0][2]).toMatch(/\/reset-password$/);
    expect(q('[role="status"]').textContent).toBe("If that email has an account, a reset link is on its way. Check your inbox and spam folder.");
  });

  it("forgot password failure: same message", async () => {
    reset.mockResolvedValue({ error: new Error("x") });
    await render();
    await act(async () => { byText("Forgot password?").click(); });
    await setValue(q('[aria-label="Email"]'), "x@example.com");
    await submit();
    expect(alertText()).toBe("Something went wrong. Please try again in a few minutes.");
  });

  it("set a new password: same labels, button and expired state", async () => {
    await act(async () => root.render(<ResetPassword onDone={() => {}} onLogin={() => {}} />));
    expect(q("h1").textContent).toBe("Set a new password");
    expect(q('[aria-label="New password"]').className).toMatch(/\bzc-input\b/);
    expect(q('[aria-label="Confirm new password"]')).toBeTruthy();
    expect(q('button[type="submit"]').textContent).toBe("Set new password");
    act(() => root.unmount()); root = createRoot(host); // expired is read when the screen opens
    await act(async () => root.render(<ResetPassword hasSession={false} onDone={() => {}} onLogin={() => {}} />));
    expect(alertText()).toBe(AUTH_MESSAGES.resetLinkExpired);
    expect(byText("Back to log in")).toBeTruthy();
  });
});
