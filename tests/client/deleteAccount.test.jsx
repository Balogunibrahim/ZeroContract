// @vitest-environment happy-dom
// ZC 113: the browser side of account deletion.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const clearPending = vi.fn(async () => {});
vi.mock("../../src/lib/offline/pendingShifts", () => ({ clearPendingShifts: () => clearPending() }));

import { deleteMyAccount, clearLocalUserData, DELETE_ACCOUNT_MESSAGES } from "../../src/services/authService.js";
import DeleteAccount, { CONFIRM_WORD } from "../../src/components/DeleteAccount.jsx";

function fakeSupabase(result, { signOutThrows = false } = {}) {
  const calls = { invoke: [], signOut: [] };
  return {
    calls,
    functions: { invoke: async (name, opts) => { calls.invoke.push([name, opts]); if (result instanceof Error) throw result; return result; } },
    auth: { signOut: async (o) => { calls.signOut.push(o); if (signOutThrows) throw new Error("403"); return { error: null }; } },
  };
}
const httpError = (status, body) => ({ name: "FunctionsHttpError", context: new Response(JSON.stringify(body), { status }) });

beforeEach(() => {
  clearPending.mockClear();
  localStorage.clear();
  sessionStorage.clear();
});

describe("deleteMyAccount", () => {
  it("a. asks the Edge Function with only a confirmation, never a user id", async () => {
    const sb = fakeSupabase({ data: { deleted: true }, error: null });
    expect(await deleteMyAccount(sb)).toBeNull();
    expect(sb.calls.invoke).toEqual([["delete-account", { body: { confirm: true } }]]);
    expect(JSON.stringify(sb.calls.invoke)).not.toMatch(/user_?id|"id"/i);
  });

  it("signs out locally and clears session and user data after success", async () => {
    localStorage.setItem("sb-jsvpkkvlnixehpixkkhs-auth-token", "{\"access_token\":\"x\"}");
    localStorage.setItem("zc_unrelated_device_pref", "keep");
    sessionStorage.setItem("zc_pending_profile", "{}");
    sessionStorage.setItem("zc_weather", "{}");
    const sb = fakeSupabase({ data: { deleted: true }, error: null });
    await deleteMyAccount(sb);
    expect(sb.calls.signOut).toEqual([{ scope: "local" }]);
    expect(localStorage.getItem("sb-jsvpkkvlnixehpixkkhs-auth-token")).toBeNull();
    expect(localStorage.getItem("zc_unrelated_device_pref")).toBe("keep");
    expect(sessionStorage.getItem("zc_pending_profile")).toBeNull();
    expect(sessionStorage.getItem("zc_weather")).toBeNull();
    expect(clearPending).toHaveBeenCalled();
  });

  it("still clears the stored session when sign out fails (server session already gone)", async () => {
    localStorage.setItem("sb-abc-auth-token", "x");
    await clearLocalUserData(fakeSupabase(null, { signOutThrows: true }));
    expect(localStorage.getItem("sb-abc-auth-token")).toBeNull();
  });

  it("keeps the user signed in and shows the server's message when deletion fails", async () => {
    sessionStorage.setItem("zc_pending_profile", "{}");
    const sb = fakeSupabase({ data: null, error: httpError(502, { error: "billing", message: "We couldn't cancel your Zero+ subscription, so your account hasn't been deleted. Try again in a few minutes." }) });
    expect(await deleteMyAccount(sb)).toMatch(/couldn't cancel your Zero\+/);
    expect(sb.calls.signOut).toEqual([]);
    expect(sessionStorage.getItem("zc_pending_profile")).toBe("{}");
  });

  it("uses safe fallbacks for unreadable errors and network failures", async () => {
    expect(await deleteMyAccount(fakeSupabase({ data: null, error: { name: "FunctionsHttpError", context: new Response("{}", { status: 500 }) } }))).toBe(DELETE_ACCOUNT_MESSAGES.failed);
    expect(await deleteMyAccount(fakeSupabase({ data: null, error: { name: "FunctionsFetchError" } }))).toBe(DELETE_ACCOUNT_MESSAGES.network);
    expect(await deleteMyAccount(fakeSupabase(new TypeError("Failed to fetch")))).toBe(DELETE_ACCOUNT_MESSAGES.network);
    expect(await deleteMyAccount(fakeSupabase({ data: { deleted: false }, error: null }))).toBe(DELETE_ACCOUNT_MESSAGES.failed);
  });
});

// ---- The Profile control ---------------------------------------------------

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const buttons = () => [...document.querySelectorAll("button")];
const button = (text) => buttons().find((b) => b.textContent.trim() === text);
const click = async (el) => { await act(async () => { el.click(); }); await flush(); };
const type = (el, v) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
});

async function render(props) {
  await act(async () => root.render(<DeleteAccount onDelete={vi.fn(async () => null)} {...props} />));
}

describe("DeleteAccount", () => {
  it("shows a clearly labelled Delete account option", async () => {
    await render();
    expect(button("Delete account")).toBeTruthy();
  });

  it("explains what is removed, then needs the typed final confirmation", async () => {
    const onDelete = vi.fn(async () => null);
    await render({ onDelete });
    await click(button("Delete account"));
    const text = document.body.textContent;
    expect(text).toContain("Delete your account?");
    expect(text).toContain("permanently deletes your Zero Contract account");
    expect(text).toContain("can't be undone");
    expect(text).toMatch(/Every shift/);
    expect(onDelete).not.toHaveBeenCalled();

    await click(button("Continue"));
    expect(document.body.textContent).toContain("Final confirmation");
    const final = button("Delete account permanently");
    expect(final.disabled).toBe(true);
    await click(final);
    expect(onDelete).not.toHaveBeenCalled();

    await type(document.querySelector("input"), "delet");
    expect(button("Delete account permanently").disabled).toBe(true);
    await type(document.querySelector("input"), CONFIRM_WORD.toLowerCase());
    expect(button("Delete account permanently").disabled).toBe(false);
    await click(button("Delete account permanently"));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("Cancel closes without deleting", async () => {
    const onDelete = vi.fn(async () => null);
    await render({ onDelete });
    await click(button("Delete account"));
    await click(button("Cancel"));
    expect(document.body.textContent).not.toContain("Delete your account?");
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("shows the error and stays open when deletion fails", async () => {
    await render({ onDelete: vi.fn(async () => "We couldn't delete your account. Nothing has been removed. Please try again.") });
    await click(button("Delete account"));
    await click(button("Continue"));
    await type(document.querySelector("input"), CONFIRM_WORD);
    await click(button("Delete account permanently"));
    expect(document.querySelector('[role="alert"]').textContent).toContain("Nothing has been removed");
    expect(button("Delete account permanently")).toBeTruthy();
  });

  it("warns Zero+ members that the subscription is cancelled", async () => {
    await render({ isPlus: true });
    await click(button("Delete account"));
    expect(document.body.textContent).toContain("Zero+ subscription will be cancelled straight away");
  });
});
