// ZC 112: backgrounding never signs the user out; on screen inactivity still does.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { createIdleTimer, IDLE_MS, WARN_MS } from "../../src/lib/idleTimer.js";

const MIN = 60 * 1000;
let events;
const make = () => createIdleTimer({
  onWarn: () => events.push("warn"),
  onActive: () => events.push("active"),
  onExpire: () => events.push("expire"),
});

beforeEach(() => { vi.useFakeTimers(); events = []; });
afterEach(() => vi.useRealTimers());

describe("on screen inactivity", () => {
  it("warns a minute before and signs out after 30 minutes", () => {
    const t = make();
    t.resume();
    vi.advanceTimersByTime(IDLE_MS - WARN_MS - 1);
    expect(events).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(events).toEqual(["warn"]);
    vi.advanceTimersByTime(WARN_MS);
    expect(events).toEqual(["warn", "expire"]);
    expect(t.running).toBe(false);
  });

  it("any activity starts the countdown again and clears the warning", () => {
    const t = make();
    t.resume();
    vi.advanceTimersByTime(29.5 * MIN);
    expect(events).toEqual(["warn"]);
    t.activity();
    expect(events).toEqual(["warn", "active"]);
    vi.advanceTimersByTime(29 * MIN - 1);
    expect(events).toEqual(["warn", "active"]);
    vi.advanceTimersByTime(1);
    expect(events).toEqual(["warn", "active", "warn"]);
  });
});

describe("backgrounding", () => {
  it("never signs out while the app is in the background, however long", () => {
    const t = make();
    t.resume();
    vi.advanceTimersByTime(10 * MIN);
    t.pause();
    vi.advanceTimersByTime(24 * 60 * MIN);
    expect(events).toEqual([]);
    expect(t.running).toBe(false);
  });

  it("coming back starts a fresh 30 minutes, so there's no sign out on return", () => {
    const t = make();
    t.resume();
    vi.advanceTimersByTime(25 * MIN);
    t.pause();
    vi.advanceTimersByTime(60 * MIN);
    t.resume();
    vi.advanceTimersByTime(28 * MIN);
    expect(events).toEqual([]);
    vi.advanceTimersByTime(2 * MIN);
    expect(events).toEqual(["warn", "expire"]);
  });

  it("going to the background while the warning shows clears it", () => {
    const t = make();
    t.resume();
    vi.advanceTimersByTime(29.5 * MIN);
    t.pause();
    vi.advanceTimersByTime(10 * MIN);
    expect(events).toEqual(["warn", "active"]);
  });

  it("activity while in the background doesn't start the countdown", () => {
    const t = make();
    t.pause();
    t.activity();
    vi.advanceTimersByTime(60 * MIN);
    expect(events).toEqual([]);
  });

  it("stop ends everything", () => {
    const t = make();
    t.resume();
    t.stop();
    vi.advanceTimersByTime(60 * MIN);
    expect(events).toEqual([]);
  });
});

describe("App wiring", () => {
  // ZC 010 moved the wiring from App.jsx into useIdleSignOut.
  const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const hook = readFileSync(new URL("../../src/features/auth/useIdleSignOut.js", import.meta.url), "utf8");

  it("has no sign out on backgrounding", () => {
    for (const src of [app, hook]) {
      expect(src).not.toMatch(/GRACE_MS/);
      expect(src).not.toMatch(/visibilityState === "hidden"\)\s*\{\s*timer = setTimeout\(\(\) => supabase\.auth\.signOut/);
    }
  });

  it("automatic and warning sign outs end only this device's session", () => {
    expect(hook).toMatch(/onExpire: \(\) => \{[^}]*signOutThisDevice\(supabase\)/);
    expect(hook).toMatch(/signOutNow: \(\) => signOutThisDevice\(supabase\)/);
    expect(app).toMatch(/onClick=\{idle\.signOutNow\}>Sign out now/);
  });

  it("pauses on hidden and resumes on visible", () => {
    expect(hook).toMatch(/visibilityState === "hidden" \? idle\.pause\(\) : idle\.resume\(\)/);
    expect(app).toMatch(/const idle = useIdleSignOut\(\);/);
  });
});
