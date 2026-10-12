// @vitest-environment happy-dom
// Sign in redesign PR 2: sign up form, check your email screen with resend,
// and sign up details reaching the profile from another tab.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { AuthApiError } from "@supabase/auth-js";
import { AUTH_MESSAGES } from "../../src/lib/authErrors.js";
import { signupMetadata, signUpWithEmail, resendSignupEmail, PRIVACY_POLICY_VERSION } from "../../src/services/authService.js";
import { profileFieldsFromUser } from "../../src/services/profileService.js";

const signUp = vi.fn();
const resend = vi.fn();
const createProfile = vi.fn();
vi.mock("../../src/lib/supabaseClient", () => ({ supabase: { auth: {} } }));
vi.mock("../../src/services/authService", async (orig) => ({
  ...(await orig()),
  signUpWithEmail: (...a) => signUp(...a),
  resendSignupEmail: (...a) => resend(...a),
  signInWithEmail: vi.fn(),
  signInWithProvider: vi.fn(),
  sendPasswordReset: vi.fn(),
}));
vi.mock("../../src/services/profileService", async (orig) => ({ ...(await orig()), createProfile: (...a) => createProfile(...a) }));
const { default: AuthScreen } = await import("../../src/components/AuthScreen.jsx");
const real = await vi.importActual("../../src/services/authService.js");
const realProfile = await vi.importActual("../../src/services/profileService.js");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(async () => {
  signUp.mockReset(); resend.mockReset(); createProfile.mockReset(); sessionStorage.clear();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

const setValue = (el, v) => act(() => {
  const proto = el.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const flush = () => act(async () => {
  if (vi.isFakeTimers()) { vi.advanceTimersByTime(0); await Promise.resolve(); await Promise.resolve(); }
  else await new Promise((r) => setTimeout(r, 0));
});
const q = (sel) => host.querySelector(sel);
const f = (label) => q(`[aria-label="${label}"]`);
const byText = (t) => [...host.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
const errorFor = (label) => { const el = f(label); const id = el?.getAttribute("aria-describedby")?.split(" ").find((x) => x.endsWith("-error")); return id ? document.getElementById(id)?.textContent : undefined; };
const open = () => act(async () => root.render(<AuthScreen initialMode="signup" onShowPrivacy={() => {}} />));
const fireSubmit = () => q("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
const submit = async () => { await act(async () => { fireSubmit(); }); await flush(); };
async function fill({ first = "Sam", email = "sam+zc1@example.com", pw = "correct-horse", confirm = pw, region = "scotland", consent = true } = {}) {
  await setValue(f("First name"), first);
  await setValue(f("Email"), email);
  await setValue(f("Password"), pw);
  await setValue(f("Confirm password"), confirm);
  await setValue(f("Tax region"), region);
  if (consent) await act(() => { q('input[type="checkbox"]').click(); });
}

describe("form", () => {
  it("asks for first name, email, password, confirm password, tax region and consent only", async () => {
    await open();
    for (const l of ["First name", "Email", "Password", "Confirm password", "Tax region"]) expect(f(l), l).toBeTruthy();
    expect(f("Last name")).toBeNull();
    expect(f("Profession")).toBeNull();
    expect(q('input[type="checkbox"]')).toBeTruthy();
    expect([...f("Tax region").options].map((o) => o.value)).toEqual(["rest_of_uk", "scotland", "skip"]);
    expect(f("Tax region").value).toBe("rest_of_uk");
  });

  it("password and confirm password have independent show/hide buttons", async () => {
    await open();
    const pw = f("Password"); const cf = f("Confirm password");
    await act(async () => { q('button[aria-label="Show password"]').click(); });
    expect(pw.type).toBe("text");
    expect(cf.type).toBe("password");
    await act(async () => { q('button[aria-label="Show confirm password"]').click(); });
    expect(cf.type).toBe("text");
    await act(async () => { q('button[aria-label="Show password"]').click(); });
    expect(pw.type).toBe("password");
    expect(cf.type).toBe("text");
  });

  it("shows the password requirement and live hints", async () => {
    await open();
    expect(host.textContent).toContain("At least 8 characters");
    await setValue(f("Password"), "12345678");
    expect(host.textContent).toContain("✓ At least 8 characters");
    await setValue(f("Confirm password"), "12345678");
    expect(host.textContent).toContain("✓ Passwords match");
  });

  it("all inputs are the 16px shared style with linked labels", async () => {
    await open();
    for (const l of ["First name", "Email", "Password", "Confirm password", "Tax region"]) {
      const el = f(l);
      expect(el.className, l).toMatch(/\bzc-input\b/);
      expect(q(`label[for="${el.id}"]`)?.textContent, l).toBe(l);
    }
  });
});

describe("inline validation", () => {
  it("an empty submit marks each field, sends nothing, and focuses the first problem", async () => {
    await open();
    await submit();
    expect(errorFor("First name")).toBe("Enter your first name.");
    expect(errorFor("Email")).toBe("Enter your email address.");
    expect(errorFor("Password")).toBe(AUTH_MESSAGES.weakPassword);
    expect(errorFor("Confirm password")).toBe("Enter your password again.");
    expect(q("#signup-consent-error").textContent).toBe("You need to accept the privacy policy to create an account.");
    expect(f("First name").getAttribute("aria-invalid")).toBe("true");
    expect(host.textContent).not.toContain("At least 8 characters"); // the hint gives way to the error
    expect(signUp).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(f("First name"));
  });

  it("a mismatched confirmation is shown next to the confirm field", async () => {
    await open();
    await fill({ confirm: "different-horse" });
    await submit();
    expect(errorFor("Confirm password")).toBe("Passwords don't match.");
    expect(errorFor("Password")).toBeUndefined();
    expect(signUp).not.toHaveBeenCalled();
  });

  it("an invalid email and a missing consent are each explained", async () => {
    await open();
    await fill({ email: "not-an-email", consent: false });
    await submit();
    expect(errorFor("Email")).toBe(AUTH_MESSAGES.invalidEmail);
    expect(q("#signup-consent-error")).toBeTruthy();
    expect(signUp).not.toHaveBeenCalled();
  });

  it("exactly 8 characters is accepted; 7 is not", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u" }, session: null }, error: null });
    await open();
    await fill({ pw: "1234567" });
    await submit();
    expect(errorFor("Password")).toBe(AUTH_MESSAGES.weakPassword);
    await setValue(f("Password"), "12345678");
    await setValue(f("Confirm password"), "12345678");
    await submit();
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it("editing a field clears its own error", async () => {
    await open();
    await submit();
    await setValue(f("First name"), "S");
    expect(errorFor("First name")).toBeUndefined();
    expect(errorFor("Email")).toBe("Enter your email address.");
  });
});

describe("sending", () => {
  it("sends the details with the sign up and shows Creating account… until Supabase answers", async () => {
    let done;
    signUp.mockReturnValue(new Promise((r) => { done = r; }));
    await open();
    await fill();
    await submit();
    const btn = q('button[type="submit"]');
    expect(btn.textContent).toBe("Creating account…");
    expect(btn.disabled).toBe(true);
    expect(host.textContent).not.toContain(AUTH_MESSAGES.confirmEmail); // nothing claimed yet
    expect(signUp.mock.calls[0].slice(1)).toEqual(["sam+zc1@example.com", "correct-horse", { firstName: "Sam", taxRegion: "scotland" }]);
    await act(async () => { done({ data: { user: { id: "u" }, session: null }, error: null }); });
    await flush();
    expect(q("h1").textContent).toBe("Check your email");
  });

  it("a second tap while sending does not send twice", async () => {
    signUp.mockReturnValue(new Promise(() => {}));
    await open();
    await fill();
    await act(async () => { fireSubmit(); fireSubmit(); });
    await flush();
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it("a failure keeps the form, shows the message and re-enables the button", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError("email rate limit exceeded", 429, "over_email_send_rate_limit") });
    await open();
    await fill();
    await submit();
    expect(q('[role="alert"]').textContent).toBe(AUTH_MESSAGES.rateLimited);
    expect(q('button[type="submit"]').disabled).toBe(false);
    expect(q("h1").textContent).toBe("Create account");
  });

  it("keeps the details for this tab too (first name, tax region; last name and profession empty)", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u" }, session: null }, error: null });
    await open();
    await fill({ first: "  Sam  " });
    await submit();
    expect(JSON.parse(sessionStorage.getItem("zc_pending_profile"))).toEqual({ first_name: "Sam", last_name: "", profession: "", tax_region: "scotland" });
  });
});

describe("check your email and resend", () => {
  async function toConfirm() {
    signUp.mockResolvedValue({ data: { user: { id: "u" }, session: null }, error: null });
    await open();
    await fill();
    await submit();
  }
  const tick = async (n) => { for (let i = 0; i < n; i++) await act(async () => { vi.advanceTimersByTime(1000); }); };

  it("is neutral, names the email, and never says the account was created", async () => {
    await toConfirm();
    expect(q('[role="status"]').textContent).toBe("Check your email to finish signing up.");
    expect(host.textContent).toContain("sam+zc1@example.com");
    expect(host.textContent).toMatch(/If .* can be used for a new account/);
    expect(host.textContent).not.toMatch(/Account created/i);
  });

  it("resend waits 60 seconds, sends once, then waits again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resend.mockResolvedValue({ data: {}, error: null });
    await toConfirm();
    const btn = () => [...host.querySelectorAll("button")].find((b) => /Resend email/.test(b.textContent));
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toBe("Resend email in 60s");
    await tick(59);
    expect(btn().disabled).toBe(true);
    await tick(1);
    expect(btn().textContent).toBe("Resend email");
    await act(async () => { btn().click(); btn().click(); });
    await act(async () => { await Promise.resolve(); });
    expect(resend).toHaveBeenCalledTimes(1);
    expect(resend.mock.calls[0][1]).toBe("sam+zc1@example.com");
    expect(host.textContent).toContain("If a sign up is waiting for confirmation, we've sent another link.");
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toBe("Resend email in 60s");
  });

  it("a rate limited resend explains itself and still waits", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resend.mockResolvedValue({ data: null, error: new AuthApiError("For security purposes, you can only request this after 29 seconds.", 429, "over_email_send_rate_limit") });
    await toConfirm();
    await tick(60);
    await act(async () => { byText("Resend email").click(); });
    await act(async () => { await Promise.resolve(); });
    expect(q('[role="alert"]').textContent).toBe("Too many emails requested. Please wait a few minutes, then try again.");
  });

  it("a network failure on resend is explained", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    resend.mockRejectedValue(new TypeError("Failed to fetch"));
    await toConfirm();
    await tick(60);
    await act(async () => { byText("Resend email").click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(q('[role="alert"]').textContent).toBe("Couldn't send the email. Check your connection and try again.");
  });

  it("Use a different email goes back to the form with the email kept", async () => {
    await toConfirm();
    await act(async () => { byText("Use a different email").click(); });
    expect(q("h1").textContent).toBe("Create account");
    expect(f("Email").value).toBe("sam+zc1@example.com");
  });
});

describe("services", () => {
  it("sign up details: trimmed first name, known tax region, consent flag and policy version", () => {
    expect(signupMetadata({ firstName: "  Sam ", taxRegion: "scotland" })).toEqual({ first_name: "Sam", tax_region: "scotland", privacy_consent: true, privacy_policy_version: PRIVACY_POLICY_VERSION });
    expect(signupMetadata({ firstName: "Sam", taxRegion: "mars" }).tax_region).toBe("rest_of_uk");
    expect(PRIVACY_POLICY_VERSION).toBe("2026-10");
  });

  it("signUpWithEmail sends them as user metadata; resend asks for the signup email", async () => {
    const calls = [];
    const sb = { auth: { signUp: async (a) => calls.push(["signUp", a]), resend: async (a) => calls.push(["resend", a]) } };
    await real.signUpWithEmail(sb, "a@b.co", "pw-12345", { firstName: "Al", taxRegion: "skip" });
    await real.resendSignupEmail(sb, "a@b.co");
    expect(calls).toEqual([
      ["signUp", { email: "a@b.co", password: "pw-12345", options: { data: { first_name: "Al", tax_region: "skip", privacy_consent: true, privacy_policy_version: "2026-10" } } }],
      ["resend", { type: "signup", email: "a@b.co" }],
    ]);
    expect(typeof signUpWithEmail).toBe("function");
    expect(typeof resendSignupEmail).toBe("function");
  });

  it("the profile uses the sign up details when this tab has none (link opened elsewhere)", () => {
    const user = { email: "sam@example.com", user_metadata: { first_name: "Sam", tax_region: "scotland", privacy_consent: true } };
    expect(realProfile.profileFieldsFromUser(user, null)).toEqual({ first_name: "Sam", last_name: "", profession: "", tax_region: "scotland" });
    expect(profileFieldsFromUser({ user_metadata: { first_name: "Sam", tax_region: "x" } }).tax_region).toBe("rest_of_uk");
  });

  it("this tab's details still win, and provider names still work", () => {
    expect(profileFieldsFromUser({ user_metadata: { first_name: "Meta" } }, { first_name: "Form", tax_region: "skip" }).first_name).toBe("Form");
    expect(profileFieldsFromUser({ email: "a@b.c", user_metadata: { full_name: "Ibrahim Ade Balogun" } })).toEqual({ first_name: "Ibrahim", last_name: "Ade Balogun", profession: "", tax_region: "rest_of_uk" });
  });

  it("consent is still recorded on the profile exactly as before (no new columns)", () => {
    const row = realProfile.newProfileRow("u1", { first_name: "Sam" }, {}, new Date("2026-10-12T10:00:00Z"));
    expect(row).toMatchObject({ id: "u1", first_name: "Sam", privacy_consent: true, privacy_consent_at: "2026-10-12T10:00:00.000Z" });
  });
});

describe("privacy policy wording", () => {
  it("says profile details are collected at signup or through Profile", () => {
    expect(readFileSync(resolve("src/components/PrivacyPolicy.jsx"), "utf8")).toMatch(/your first name, last name, and profession\. Collected at signup or through your Profile to personalise your experience\./);
  });
});

describe("D6: the app and the database agree on the policy version", () => {
  it("PRIVACY_POLICY_VERSION is one the D6 migration accepts", () => {
    const migration = readFileSync(resolve("supabase/migrations/20261012140000_d6_privacy_consents.sql"), "utf8");
    const allowed = [...migration.matchAll(/version (?:not )?in \(([^)]*)\)/g)].map((m) => m[1]);
    expect(allowed.length).toBeGreaterThanOrEqual(2); // table check and trigger check
    for (const list of allowed) expect(list).toContain(`'${PRIVACY_POLICY_VERSION}'`);
  });
});
