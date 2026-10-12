// @vitest-environment happy-dom
// Reset password validation. Production showed "Your password must be at
// least 8 characters." for an 11 character password: Supabase had answered
// same_password ("New password should be different from the old password."),
// and that text matched the weak password rule first.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError, AuthWeakPasswordError } from "@supabase/auth-js";
import { AUTH_MESSAGES, passwordUpdateMessage } from "../../src/lib/authErrors.js";

const updatePassword = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {} } }));
vi.mock("../../src/services/authService", () => ({ updatePassword: (...a) => updatePassword(...a) }));
const { default: ResetPassword } = await import("../../src/components/ResetPassword.jsx");

const SAME = "Choose a password you haven't used for this account before.";
const sameError = () => new AuthApiError("New password should be different from the old password.", 422, "same_password");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(async () => {
  updatePassword.mockReset();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => root.render(<ResetPassword onDone={() => {}} onLogin={() => {}} />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const setValue = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
async function submitWith(pw, confirm = pw) {
  await setValue(host.querySelector('[aria-label="New password"]'), pw);
  await setValue(host.querySelector('[aria-label="Confirm new password"]'), confirm);
  await act(async () => { host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const alertText = () => host.querySelector('[role="alert"]')?.textContent ?? "";

describe("client side checks use the typed values", () => {
  it("7 characters: blocked before Supabase", async () => {
    await submitWith("abcdefg");
    expect(alertText()).toBe("Password must be at least 8 characters.");
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("exactly 8 characters: sent to Supabase with that value", async () => {
    updatePassword.mockResolvedValue({ data: {}, error: null });
    await submitWith("abcdefgh");
    expect(updatePassword).toHaveBeenCalledTimes(1);
    expect(updatePassword.mock.calls[0][1]).toBe("abcdefgh");
    expect(alertText()).toBe("");
  });

  it("11 characters: sent with the latest value, no length message", async () => {
    updatePassword.mockResolvedValue({ data: {}, error: null });
    await setValue(host.querySelector('[aria-label="New password"]'), "short");
    await submitWith("elevenchars");
    expect(updatePassword.mock.calls[0][1]).toBe("elevenchars");
    expect(alertText()).not.toMatch(/at least 8/);
  });

  it("mismatched confirmation: its own message, checked before length", async () => {
    await submitWith("abc", "abd");
    expect(alertText()).toBe("Passwords don't match.");
    await submitWith("longenough1", "longenough2");
    expect(alertText()).toBe("Passwords don't match.");
    expect(updatePassword).not.toHaveBeenCalled();
  });
});

describe("Supabase answers are labelled correctly", () => {
  it("same_password (the production case) says to choose a new password, not the length rule", async () => {
    updatePassword.mockResolvedValue({ data: { user: null }, error: sameError() });
    await submitWith("elevenchars");
    expect(alertText()).toBe(SAME);
    expect(alertText()).not.toBe(AUTH_MESSAGES.weakPassword);
  });

  it("same_password by code or by text alone", () => {
    expect(passwordUpdateMessage(sameError())).toBe(SAME);
    expect(passwordUpdateMessage({ code: "same_password", message: "x" })).toBe(SAME);
    expect(passwordUpdateMessage({ message: "New password should be different from the old password." })).toBe(SAME);
  });

  it("a real weak password is still reported as weak", () => {
    expect(passwordUpdateMessage(new AuthWeakPasswordError("Password should be at least 8 characters.", 422, ["length"]))).toBe(AUTH_MESSAGES.weakPassword);
    expect(passwordUpdateMessage({ code: "weak_password", message: "Password should be at least 8 characters." })).toBe(AUTH_MESSAGES.weakPassword);
  });
});
