// @vitest-environment happy-dom
// Password reset: the screen must leave after a confirmed update. Before this
// fix the recovery flag in App was frozen in useState and onDone only
// rewrote the URL, so the screen stayed on "Updating…" forever.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError, AuthSessionMissingError, AuthWeakPasswordError } from "@supabase/auth-js";
import { AUTH_MESSAGES, isRecoverySessionMissing } from "../../src/lib/authErrors.js";

const updatePassword = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {} } }));
vi.mock("../../src/services/authService", () => ({ updatePassword: (...a) => updatePassword(...a) }));

const { default: ResetPassword } = await import("../../src/components/ResetPassword.jsx");
const { useRecoveryRoute, isRecoveryHash, isFailedRecoveryLink } = await import("../../src/features/auth/useRecoveryRoute.js");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { updatePassword.mockReset(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

const setValue = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const fireSubmit = () => host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
const submit = async () => { await act(async () => { fireSubmit(); }); await flush(); };
const fill = async (pw = "new-password-1", confirm = pw) => {
  await setValue(host.querySelector('[aria-label="New password"]'), pw);
  await setValue(host.querySelector('[aria-label="Confirm new password"]'), confirm);
};
const button = () => host.querySelector("button");
const alertText = () => host.querySelector('[role="alert"]')?.textContent ?? "";
const statusText = () => host.querySelector('[role="status"]')?.textContent ?? "";
const render = (props = {}) => act(async () => root.render(<ResetPassword onDone={() => {}} onLogin={() => {}} redirectMs={5} {...props} />));

// The same wiring as App.jsx: the recovery route decides what shows.
function RecoveryHarness({ session = true }) {
  const recovery = useRecoveryRoute();
  if (!recovery.active) return <p data-testid="ledger">ledger</p>;
  return <ResetPassword hasSession={session && !recovery.linkFailed} onDone={recovery.leave} onLogin={recovery.leave} redirectMs={5} />;
}

describe("successful reset", () => {
  it("shows success only after Supabase confirms, then navigates", async () => {
    let resolve;
    updatePassword.mockReturnValue(new Promise((r) => { resolve = r; }));
    const onDone = vi.fn();
    await render({ onDone });
    await fill();
    await submit();
    expect(button().textContent).toBe("Updating…");
    expect(statusText()).toBe("");
    await act(async () => { resolve({ data: { user: {} }, error: null }); });
    await flush();
    expect(statusText()).toMatch(/Password updated/);
    expect(button().textContent).toBe("Go to your ledger"); // loading state is gone
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("the manual button navigates straight away and the timer doesn't fire a second time", async () => {
    updatePassword.mockResolvedValue({ data: {}, error: null });
    const onDone = vi.fn();
    await render({ onDone, redirectMs: 50 });
    await fill();
    await submit();
    await act(async () => { button().click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("the manual button after the automatic redirect has fired doesn't navigate a second time", async () => {
    // A slow machine can let the timer fire before the user (or a test) clicks.
    updatePassword.mockResolvedValue({ data: {}, error: null });
    const onDone = vi.fn();
    await render({ onDone, redirectMs: 5 });
    await fill();
    await submit();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => { button().click(); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("failures reset the loading state", () => {
  it("a Supabase error shows a message and re-enables the button", async () => {
    updatePassword.mockResolvedValue({ data: null, error: new AuthWeakPasswordError("Password should be at least 8 characters", 422, ["length"]) });
    const onDone = vi.fn();
    await render({ onDone });
    await fill();
    await submit();
    expect(alertText()).toBe(AUTH_MESSAGES.weakPassword);
    expect(button().textContent).toBe("Set new password");
    expect(button().disabled).toBe(false);
    expect(statusText()).toBe("");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a thrown error is handled the same way", async () => {
    updatePassword.mockRejectedValue(new TypeError("Failed to fetch"));
    await render();
    await fill();
    await submit();
    expect(alertText()).toMatch(/update your password/);
    expect(button().disabled).toBe(false);
  });

  it("a request that never answers times out instead of hanging", async () => {
    updatePassword.mockReturnValue(new Promise(() => {}));
    await render({ timeoutMs: 10 });
    await fill();
    await submit();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(alertText()).toBe(AUTH_MESSAGES.passwordUpdateTimeout);
    expect(button().textContent).toBe("Set new password");
  });

  it("validation errors never call Supabase", async () => {
    await render();
    await fill("new-password-1", "different-1");
    await submit();
    expect(alertText()).toBe("Passwords don't match.");
    expect(updatePassword).not.toHaveBeenCalled();
  });
});

describe("missing or expired recovery session", () => {
  it("no session from the link: explains and offers log in, no form", async () => {
    const onLogin = vi.fn();
    await render({ hasSession: false, onLogin });
    expect(host.querySelector("form")).toBeNull();
    expect(alertText()).toBe(AUTH_MESSAGES.resetLinkExpired);
    await act(async () => { button().click(); });
    expect(onLogin).toHaveBeenCalledTimes(1);
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("the session disappears before submit: same explanation", async () => {
    updatePassword.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    await render();
    await fill();
    await submit();
    expect(host.querySelector("form")).toBeNull();
    expect(alertText()).toBe(AUTH_MESSAGES.resetLinkExpired);
  });

  it("recognises the session missing errors only", () => {
    expect(isRecoverySessionMissing(new AuthSessionMissingError())).toBe(true);
    expect(isRecoverySessionMissing(new AuthApiError("Session not found", 403, "session_not_found"))).toBe(true);
    expect(isRecoverySessionMissing(new AuthApiError("Invalid login credentials", 400, "invalid_credentials"))).toBe(false);
    expect(isRecoverySessionMissing(null)).toBe(false);
  });
});

describe("duplicate submissions", () => {
  it("a double tap sends one request", async () => {
    let resolve;
    updatePassword.mockReturnValue(new Promise((r) => { resolve = r; }));
    await render();
    await fill();
    await act(async () => { fireSubmit(); fireSubmit(); });
    await act(async () => { fireSubmit(); });
    expect(updatePassword).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ data: {}, error: null }); });
    await flush();
    expect(updatePassword).toHaveBeenCalledTimes(1);
  });
});

describe("recovery link opened in mobile Safari", () => {
  const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  let ua;
  beforeEach(() => {
    ua = Object.getOwnPropertyDescriptor(window.navigator, "userAgent");
    Object.defineProperty(window.navigator, "userAgent", { value: SAFARI, configurable: true });
    window.history.replaceState(null, "", "/#access_token=test-token&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery");
  });
  afterEach(() => {
    if (ua) Object.defineProperty(window.navigator, "userAgent", ua); else delete window.navigator.userAgent;
    window.history.replaceState(null, "", "/");
  });

  it("leaves the reset screen for the ledger and clears the tokens from the URL", async () => {
    updatePassword.mockResolvedValue({ data: { user: {} }, error: null });
    await act(async () => root.render(<RecoveryHarness />));
    expect(host.querySelector("h1").textContent).toBe("Set a new password");
    await fill();
    await submit();
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(host.querySelector('[data-testid="ledger"]')).not.toBeNull();
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toMatch(/access_token/);
  });

  it("an expired link goes back to log in", async () => {
    await act(async () => root.render(<RecoveryHarness session={false} />));
    await act(async () => { button().click(); });
    expect(host.querySelector('[data-testid="ledger"]')).not.toBeNull();
    expect(window.location.hash).toBe("");
  });
});

describe("recovery route", () => {
  it("only a reset link's hash opens it", () => {
    expect(isRecoveryHash("#access_token=a&type=recovery")).toBe(true);
    expect(isRecoveryHash("#type=recovery&access_token=a")).toBe(true);
    expect(isRecoveryHash("#access_token=a&type=signup")).toBe(false);
    expect(isRecoveryHash("#type=recoveryx")).toBe(false);
    expect(isRecoveryHash("")).toBe(false);
  });

  it("a link Supabase rejected is recognised only on the reset path", () => {
    const err = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
    expect(isFailedRecoveryLink("/reset-password", err, "")).toBe(true);
    expect(isFailedRecoveryLink("/reset-password/", err, "")).toBe(true);
    expect(isFailedRecoveryLink("/reset-password", "", "?error=access_denied&error_code=otp_expired")).toBe(true);
    expect(isFailedRecoveryLink("/", err, "")).toBe(false);
    expect(isFailedRecoveryLink("/reset-password", "", "")).toBe(false);
    expect(isFailedRecoveryLink("/reset-password", "#access_token=a&type=recovery", "")).toBe(false);
  });

  it("App leaves through the hook, not by only rewriting the URL", () => {
    const app = readFileSync(resolve("src/App.jsx"), "utf8");
    expect(app).toMatch(/onDone=\{recovery\.leave\}/);
    expect(app).toMatch(/hasSession=\{!!session && !recovery\.linkFailed\}/);
    expect(app).not.toMatch(/useState\(\(\) => window\.location\.hash\.includes\("type=recovery"\)\)\[0\]/);
  });
});

describe("expired or used link (Supabase redirects back with an error)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("shows the expired message even when already signed in, then clears the URL", async () => {
    window.history.replaceState(null, "", "/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    await act(async () => root.render(<RecoveryHarness session={true} />));
    expect(host.querySelector("form")).toBeNull();
    expect(alertText()).toBe(AUTH_MESSAGES.resetLinkExpired);
    await act(async () => { button().click(); });
    expect(host.querySelector('[data-testid="ledger"]')).not.toBeNull();
    expect(window.location.hash).toBe("");
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("an error on any other page doesn't open the reset screen", async () => {
    window.history.replaceState(null, "", "/#error=access_denied&error_code=otp_expired");
    await act(async () => root.render(<RecoveryHarness />));
    expect(host.querySelector('[data-testid="ledger"]')).not.toBeNull();
  });
});
