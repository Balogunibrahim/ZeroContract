// ZC 112: "Sign out" ends only the current device's session; "Sign out
// everywhere" is a separate action that ends them all.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { signOutThisDevice, signOutEverywhere } from "../../src/services/authService.js";
import ProfileTab from "../../src/tabs/ProfileTab.jsx";
import { fromRoot } from "../helpers/paths.js";

/**
 * A stand in for Supabase Auth with the same scope rules: the server keeps
 * one session per device; "local" revokes the caller's session and clears
 * its storage, "global" revokes all of the user's sessions. The default,
 * like the real client, is global.
 */
function fakeAuthServer() {
  const sessions = new Map(); // id -> { user, revoked }
  const calls = [];
  const device = (id, user = "u1") => {
    sessions.set(id, { user, revoked: false });
    let stored = id; // what this device keeps in local storage
    return {
      calls,
      get signedIn() { return !!stored && !sessions.get(stored)?.revoked; },
      auth: {
        async signOut({ scope } = { scope: "global" }) {
          calls.push(scope);
          if (!stored) return { error: null };
          const me = sessions.get(stored);
          if (scope === "global") for (const s of sessions.values()) { if (s.user === me.user) s.revoked = true; }
          else me.revoked = true;
          stored = null;
          return { error: null };
        },
      },
    };
  };
  return { device, sessions };
}

describe("Sign out (this device)", () => {
  it("clears only the current session; the user's other devices stay signed in", async () => {
    const server = fakeAuthServer();
    const phone = server.device("phone");
    const laptop = server.device("laptop");
    const tablet = server.device("tablet");
    expect(await signOutThisDevice(phone)).toBeNull();
    expect(phone.signedIn).toBe(false);
    expect(laptop.signedIn).toBe(true);
    expect(tablet.signedIn).toBe(true);
    expect(phone.calls).toEqual(["local"]);
  });

  it("always asks for scope local, never global or the default", async () => {
    const seen = [];
    await signOutThisDevice({ auth: { signOut: async (opts) => { seen.push(opts); return { error: null }; } } });
    expect(seen).toEqual([{ scope: "local" }]);
  });

  it("reports a failure instead of silently doing nothing", async () => {
    const err = await signOutThisDevice({ auth: { signOut: async () => ({ error: { message: "Failed to fetch" } }) } });
    expect(err).toBe("Failed to fetch");
  });
});

describe("Sign out everywhere", () => {
  it("is a separate action that ends every session for the user", async () => {
    const server = fakeAuthServer();
    const phone = server.device("phone");
    const laptop = server.device("laptop");
    const otherUser = server.device("other", "u2");
    expect(await signOutEverywhere(phone)).toBeNull();
    expect(phone.signedIn).toBe(false);
    expect(laptop.signedIn).toBe(false);
    expect(otherUser.signedIn).toBe(true);
    expect(phone.calls).toEqual(["global"]);
  });

  it("explains a failure (nothing is signed out when the server call fails)", async () => {
    const err = await signOutEverywhere({ auth: { signOut: async () => ({ error: { message: "x" } }) } });
    expect(err).toMatch(/other devices/);
  });
});

describe("no code relies on the global default", () => {
  const files = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(jsx?|ts)$/.test(n) ? [p] : [];
  });
  const src = files(fromRoot("src"));

  it("every signOut call in the app passes an explicit scope", () => {
    const bare = src.filter((p) => /auth\.signOut\(\s*\)/.test(readFileSync(p, "utf8")));
    expect(bare).toEqual([]);
  });

  it("Settings wires Sign out to this device and Sign out everywhere to global", () => {
    const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/onLogout=\{\(\) => signOutThisDevice\(supabase\)\}/);
    expect(app).toMatch(/onLogoutEverywhere=\{\(\) => signOutEverywhere\(supabase\)\}/);
  });
});

describe("Settings screen", () => {
  const html = renderToStaticMarkup(
    <ProfileTab profile={{ first_name: "A", settings: {} }} session={{ user: { id: "u", email: "a@b.c" } }} onSave={async () => null} onLogout={async () => null} onLogoutEverywhere={async () => null} />,
  );
  const t = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("labels the normal button clearly", () => {
    expect(t).toContain("Sign out Sign out of this device");
  });

  it("offers Sign out everywhere as its own action, with confirmation closed by default", () => {
    expect(t).toContain("Sign out everywhere");
    expect(t).not.toContain("Sign out everywhere?");
  });
});
