// ZC 013: authentication state through one store, and every Supabase Auth
// call through the auth service.
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createAuthStore } from "../../src/features/auth/authStore.js";
import { signInWithEmail, signUpWithEmail, signInWithProvider, sendPasswordReset, updatePassword } from "../../src/services/authService.js";

/** Supabase Auth stand in: resolve the stored session and emit auth events by hand. */
function fakeAuth() {
  let resolveSession;
  let rejectSession;
  let emit = () => {};
  const unsubscribe = vi.fn();
  return {
    auth: {
      getSession: vi.fn(() => new Promise((res, rej) => { resolveSession = res; rejectSession = rej; })),
      onAuthStateChange: vi.fn((cb) => { emit = cb; return { data: { subscription: { unsubscribe } } }; }),
    },
    stored: (session) => resolveSession({ data: { session } }),
    storedFails: () => rejectSession(new Error("storage blocked")),
    emit: (event, session) => emit(event, session),
    unsubscribe,
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const S = (id, token = "t1") => ({ access_token: token, user: { id, email: `${id}@x.co` } });

describe("auth state", () => {
  it("is loading until Supabase answers, then signed out when there's no session", async () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    store.subscribe(() => {});
    expect(store.getSnapshot()).toEqual({ session: null, user: null, loading: true });
    sb.stored(null);
    await flush();
    expect(store.getSnapshot()).toEqual({ session: null, user: null, loading: false });
  });

  it("restores a stored session", async () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    store.subscribe(() => {});
    sb.stored(S("u1"));
    await flush();
    expect(store.getSnapshot()).toMatchObject({ loading: false, user: { id: "u1" } });
  });

  it("follows sign in, token refresh and sign out", async () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    const changes = vi.fn();
    store.subscribe(changes);
    sb.stored(null);
    await flush();
    sb.emit("SIGNED_IN", S("u1", "t1"));
    expect(store.getSnapshot()).toMatchObject({ user: { id: "u1" }, session: { access_token: "t1" } });
    sb.emit("TOKEN_REFRESHED", S("u1", "t2"));
    expect(store.getSnapshot().session.access_token).toBe("t2"); // refreshed session is used
    sb.emit("SIGNED_OUT", null);
    expect(store.getSnapshot()).toEqual({ session: null, user: null, loading: false });
    expect(changes).toHaveBeenCalledTimes(4); // stored, signed in, refreshed, signed out
  });

  it("an auth event before the stored session arrives also ends loading", () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    store.subscribe(() => {});
    sb.emit("INITIAL_SESSION", S("u1"));
    expect(store.getSnapshot()).toMatchObject({ loading: false, user: { id: "u1" } });
  });

  it("an unreadable stored session ends loading as signed out instead of hanging", async () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    store.subscribe(() => {});
    sb.storedFails();
    await flush();
    expect(store.getSnapshot()).toEqual({ session: null, user: null, loading: false });
  });

  it("the snapshot only changes when something changed (no needless re-renders)", async () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    store.subscribe(() => {});
    const session = S("u1");
    sb.stored(session);
    await flush();
    const first = store.getSnapshot();
    sb.emit("INITIAL_SESSION", session);
    expect(store.getSnapshot()).toBe(first);
  });

  it("subscribes to Supabase once, and stops when nothing is listening", () => {
    const sb = fakeAuth();
    const store = createAuthStore(sb);
    const a = store.subscribe(() => {});
    const b = store.subscribe(() => {});
    expect(sb.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(sb.auth.getSession).toHaveBeenCalledTimes(1);
    a();
    expect(sb.unsubscribe).not.toHaveBeenCalled();
    b();
    expect(sb.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("auth actions pass Supabase's result through unchanged", () => {
  const calls = [];
  const result = { data: { session: null }, error: { message: "Invalid login credentials" } };
  const sb = { auth: new Proxy({}, { get: (_, name) => async (...args) => { calls.push([name, ...args]); return result; } }) };

  it("each action calls the right Supabase method with the right arguments", async () => {
    expect(await signInWithEmail(sb, "a@b.co", "pw")).toBe(result);
    expect(await signUpWithEmail(sb, "a@b.co", "pw")).toBe(result);
    expect(await signInWithProvider(sb, "google", "https://zerocontract.io")).toBe(result);
    expect(await sendPasswordReset(sb, "a@b.co", "https://zerocontract.io/reset-password")).toBe(result);
    expect(await updatePassword(sb, "new-password")).toBe(result);
    expect(calls).toEqual([
      ["signInWithPassword", { email: "a@b.co", password: "pw" }],
      ["signUp", { email: "a@b.co", password: "pw" }],
      ["signInWithOAuth", { provider: "google", options: { redirectTo: "https://zerocontract.io" } }],
      ["resetPasswordForEmail", "a@b.co", { redirectTo: "https://zerocontract.io/reset-password" }],
      ["updateUser", { password: "new-password" }],
    ]);
  });
});

describe("one place for authentication", () => {
  it("only the auth service and the auth store call Supabase Auth", () => {
    const root = new URL("../../", import.meta.url).pathname;
    const files = (dir) => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.jsx?$/.test(n) ? [p] : [];
    });
    const hits = files(join(root, "src")).filter((p) => /supabase\.auth\./.test(readFileSync(p, "utf8"))).map((p) => relative(root, p)).sort();
    expect(hits).toEqual(["src/features/auth/authStore.js", "src/services/authService.js"]);
  });

  it("App reads the session from useAuth", () => {
    const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/const \{ session, loading: authLoading \} = useAuth\(\);/);
    expect(app).not.toMatch(/onAuthStateChange|getSession/);
  });
});
