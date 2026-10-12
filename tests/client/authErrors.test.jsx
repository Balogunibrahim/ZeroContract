// @vitest-environment happy-dom
// Sign up showed "{}" in production (8 Oct 2026). Supabase Auth failed to
// send the confirmation email (SMTP 535), replied 500, and supabase-js
// turned that into an AuthRetryableFetchError whose message is "{}". The form
// rendered error.message. These tests pin the normaliser and the form.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError, AuthUnknownError } from "@supabase/auth-js";
import { AUTH_MESSAGES, errorText, signupErrorMessage, loginErrorMessage } from "../../src/lib/authErrors.js";

const signUp = vi.fn();
const signIn = vi.fn();
const createProfile = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {}, rpc: async () => ({ data: null }) } }));
vi.mock("../../src/services/authService", () => ({
  signUpWithEmail: (...a) => signUp(...a),
  signInWithEmail: (...a) => signIn(...a),
  signInWithProvider: async () => ({ error: null }),
  sendPasswordReset: async () => ({ error: null }),
}));
vi.mock("../../src/services/profileService", () => ({
  createProfile: (...a) => createProfile(...a),
  profileFieldsFromUser: (_u, f) => f,
}));

const BAD = ["{}", "[object Object]", "undefined", "null"];
const expectClean = (msg) => {
  expect(typeof msg).toBe("string");
  expect(msg.trim()).not.toBe("");
  for (const b of BAD) expect(msg).not.toBe(b);
  expect(msg).not.toContain("[object Object]");
  expect(msg).not.toContain("{}");
};

/**
 * The exact error supabase-js throws for a 5xx: its message is
 * JSON.stringify(response), which is "{}" in a browser (a Response has no
 * own enumerable properties). happy-dom's Response serialises differently,
 * so the browser value is used directly.
 */
const server500 = () => new AuthRetryableFetchError("{}", 500);

describe("signupErrorMessage", () => {
  it("2 existing email (code and text)", () => {
    expect(signupErrorMessage(new AuthApiError("User already registered", 422, "user_already_exists"))).toBe(AUTH_MESSAGES.emailExists);
    expect(signupErrorMessage({ message: "A user with this email address has already been registered" })).toBe(AUTH_MESSAGES.emailExists);
  });
  it("3 rate limited", () => {
    expect(signupErrorMessage(new AuthApiError("email rate limit exceeded", 429, "over_email_send_rate_limit"))).toBe(AUTH_MESSAGES.rateLimited);
    expect(signupErrorMessage({ message: "For security purposes, you can only request this after 42 seconds." })).toBe(AUTH_MESSAGES.rateLimited);
  });
  it("4 invalid email", () => {
    expect(signupErrorMessage(new AuthApiError('Email address "x@y" is invalid', 400, "email_address_invalid"))).toBe(AUTH_MESSAGES.invalidEmail);
    expect(signupErrorMessage({ msg: "Unable to validate email address: invalid format" })).toBe(AUTH_MESSAGES.invalidEmail);
  });
  it("5 weak password", () => {
    expect(signupErrorMessage(new AuthWeakPasswordError("Password should be at least 8 characters.", 422, ["length"]))).toBe(AUTH_MESSAGES.weakPassword);
    expect(signupErrorMessage({ code: "weak_password", message: "x" })).toBe(AUTH_MESSAGES.weakPassword);
  });
  it("6 network error", () => {
    expect(signupErrorMessage(new AuthRetryableFetchError("Failed to fetch", 0))).toBe(AUTH_MESSAGES.network);
    expect(signupErrorMessage(new TypeError("Failed to fetch"))).toBe(AUTH_MESSAGES.network);
    expect(signupErrorMessage(new TypeError("Load failed"))).toBe(AUTH_MESSAGES.network);
  });
  it("7 Supabase error with message", () => {
    expect(signupErrorMessage(new AuthApiError("Signups not allowed for this instance", 403, "signup_disabled"))).toBe("Signups not allowed for this instance");
  });
  it("8 error_description", () => {
    expect(errorText({ error_description: "Signups are paused for maintenance" })).toBe("Signups are paused for maintenance");
    expect(signupErrorMessage({ error_description: "Signups are paused for maintenance" })).toBe("Signups are paused for maintenance");
  });
  it("9 nested error object", () => {
    expect(signupErrorMessage({ error: { message: "Signups not allowed for this instance" } })).toBe("Signups not allowed for this instance");
    expect(signupErrorMessage({ error: { error: { message: "User already registered" } } })).toBe(AUTH_MESSAGES.emailExists);
    expect(signupErrorMessage({ error: "Email address is invalid" })).toBe(AUTH_MESSAGES.invalidEmail);
  });
  it("10 unknown values fall back to the generic message", () => {
    for (const v of [{}, [], { foo: 1 }, null, undefined, 42, true, "", "{}", "[object Object]", "null", "undefined", Symbol("x"), () => {}]) {
      expect(signupErrorMessage(v)).toBe(AUTH_MESSAGES.signupFailed);
    }
  });
  it("11 the production 500 (message \"{}\") never shows \"{}\"", () => {
    const err = server500();
    expect(err.message).toBe("{}"); // proves the reproduction matches production
    expect(signupErrorMessage(err)).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage(new AuthUnknownError("{}", null))).toBe(AUTH_MESSAGES.signupFailed);
  });
  it("12 never \"[object Object]\" and never internals", () => {
    expect(signupErrorMessage({ message: { nested: true } })).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage(new Error(String({})))).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage({ message: "Database error saving new user" })).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage({ message: "Error sending confirmation email", status: 500 })).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage({ message: '535 5.7.8 Authentication failed' })).toBe(AUTH_MESSAGES.signupFailed);
    expect(signupErrorMessage({ message: 'duplicate key value violates unique constraint "profiles_pkey"' })).toBe(AUTH_MESSAGES.signupFailed);
  });
  it("is always clean, whatever it is given", () => {
    const inputs = [server500(), {}, null, undefined, "", "{}", { error: {} }, { error: { error: { error: { error: {} } } } }, new Error(""), { message: null }, { error_description: undefined }];
    for (const v of inputs) { expectClean(signupErrorMessage(v)); expectClean(loginErrorMessage(v)); }
  });
});

describe("loginErrorMessage", () => {
  it("hides server failures and handles the network", () => {
    expect(loginErrorMessage(server500())).toBe(AUTH_MESSAGES.loginFailed);
    expect(loginErrorMessage(new AuthRetryableFetchError("Failed to fetch", 0))).toBe(AUTH_MESSAGES.loginNetwork);
    expect(loginErrorMessage({ message: "Too many requests" })).toBe("Too many requests");
  });
});

// ---- The sign up form ----------------------------------------------------

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => {
  signUp.mockReset(); signIn.mockReset(); createProfile.mockReset();
  sessionStorage.clear();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const setValue = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
const field = (label) => host.querySelector(`[aria-label="${label}"]`);
const alertText = () => host.querySelector('[role="alert"]')?.textContent ?? "";

async function openSignup() {
  const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
  await act(async () => root.render(<AuthScreen initialMode="signup" onShowPrivacy={() => {}} />));
}
async function submitSignup({ password = "correct-horse" } = {}) {
  await setValue(field("First name"), "Sam");
  await setValue(field("Email"), "sam@example.com");
  await setValue(field("Password"), password);
  await setValue(field("Confirm password"), password);
  const box = host.querySelector('input[type="checkbox"]');
  await act(() => { box.click(); });
  const form = host.querySelector("form");
  await act(async () => { form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
  await flush();
}

const user = { id: "u1", email: "sam@example.com", user_metadata: {} };

describe("SignupForm", () => {
  it("1 and 14 success with a session creates the profile and shows no error", async () => {
    signUp.mockResolvedValue({ data: { user, session: { access_token: "t" } }, error: null });
    createProfile.mockResolvedValue({ profile: { id: "u1" }, error: null });
    await openSignup();
    await submitSignup();
    expect(signUp).toHaveBeenCalledWith(expect.anything(), "sam@example.com", "correct-horse", { firstName: "Sam", taxRegion: "rest_of_uk" });
    expect(createProfile).toHaveBeenCalledWith(expect.anything(), "u1", expect.objectContaining({ first_name: "Sam", last_name: "", profession: "", tax_region: "rest_of_uk" }));
    expect(alertText()).toBe("");
    expect(JSON.parse(sessionStorage.getItem("zc_pending_profile"))).toMatchObject({ first_name: "Sam", last_name: "" });
  });

  it("13 email confirmation flow shows the neutral check your email screen", async () => {
    signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    await openSignup();
    await submitSignup();
    expect(createProfile).not.toHaveBeenCalled();
    expect(host.textContent).toContain(AUTH_MESSAGES.confirmEmail);
    expect(host.textContent).toContain("Check your email");
    expect(host.textContent).not.toMatch(/Account created/);
  });

  it("15 profile creation failing does not block sign up", async () => {
    signUp.mockResolvedValue({ data: { user, session: { access_token: "t" } }, error: null });
    createProfile.mockResolvedValue({ profile: null, error: new Error("insert failed"), cause: "db" });
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe("");
    expect(sessionStorage.getItem("zc_pending_profile")).not.toBeNull(); // retried on first load

    // Even a throw is contained.
    createProfile.mockRejectedValue(new Error("boom"));
    await act(() => root.unmount());
    root = createRoot(host);
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe("");
  });

  it("11 the production 500 renders the generic message, never \"{}\"", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: server500() });
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe(AUTH_MESSAGES.signupFailed);
    for (const b of BAD) expect(alertText()).not.toBe(b);
    expect(host.textContent).not.toContain("{}");
    expect(createProfile).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("zc_pending_profile")).toBeNull();
  });

  it("12 a plain object error never renders \"[object Object]\"", async () => {
    signUp.mockResolvedValue({ data: null, error: { error: {} } });
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe(AUTH_MESSAGES.signupFailed);
    expect(host.textContent).not.toContain("[object Object]");
  });

  it("2 existing email", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError("User already registered", 422, "user_already_exists") });
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe(AUTH_MESSAGES.emailExists);
  });

  it("3 rate limited", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError("email rate limit exceeded", 429, "over_email_send_rate_limit") });
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe(AUTH_MESSAGES.rateLimited);
  });

  it("6 a thrown network failure is caught and explained", async () => {
    signUp.mockRejectedValue(new TypeError("Failed to fetch"));
    await openSignup();
    await submitSignup();
    expect(alertText()).toBe(AUTH_MESSAGES.network);
    expect(host.querySelector('button[type="submit"]').disabled).toBe(false);
  });

  it("5 short password is stopped before Supabase", async () => {
    await openSignup();
    await submitSignup({ password: "short" });
    expect(signUp).not.toHaveBeenCalled();
    // Shown next to the password field (inline), not as a form level alert.
    expect(host.querySelector(".zc-field__error")?.textContent).toBe(AUTH_MESSAGES.weakPassword);
  });
});

describe("LoginForm", () => {
  it("a 500 on log in never renders \"{}\"", async () => {
    signIn.mockResolvedValue({ data: null, error: server500() });
    const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
    await act(async () => root.render(<AuthScreen onShowPrivacy={() => {}} />));
    await setValue(field("Email"), "sam@example.com");
    await setValue(field("Password"), "correct-horse");
    await act(async () => { host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(alertText()).toBe(AUTH_MESSAGES.loginFailed);
    expect(host.textContent).not.toContain("{}");
  });
});
