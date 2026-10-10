// Audit S6: screens load on demand. A failed chunk (page older than the
// current deploy) reloads once, never in a loop, and never while offline.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { loadChunk, SCREEN_CHUNKS } from "../../src/app/lazyScreens.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

describe("loadChunk", () => {
  it("returns the module when the import works", async () => {
    const mod = { default: () => null };
    expect(await loadChunk(async () => mod, { storage: memory(), reload: vi.fn() })).toBe(mod);
  });

  it("reloads once when a chunk is missing after a deploy", async () => {
    const reload = vi.fn();
    const p = loadChunk(async () => { throw new TypeError("Failed to fetch dynamically imported module"); }, { storage: memory(), reload, now: () => 1_000_000 });
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(await Promise.race([p.then(() => "settled", () => "settled"), new Promise((r) => setTimeout(() => r("pending"), 20))])).toBe("pending");
  });

  it("does not reload again within a minute: the error reaches the error boundary", async () => {
    const storage = memory();
    const reload = vi.fn();
    const fail = async () => { throw new Error("chunk missing"); };
    loadChunk(fail, { storage, reload, now: () => 1_000_000 });
    await new Promise((r) => setTimeout(r, 0));
    await expect(loadChunk(fail, { storage, reload, now: () => 1_030_000 })).rejects.toThrow("chunk missing");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never reloads while offline", async () => {
    const reload = vi.fn();
    await expect(loadChunk(async () => { throw new Error("offline"); }, { storage: memory(), reload, online: () => false })).rejects.toThrow("offline");
    expect(reload).not.toHaveBeenCalled();
  });

  it("still works when storage is blocked", async () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    const reload = vi.fn();
    loadChunk(async () => { throw new Error("x"); }, { storage: blocked, reload, now: () => 1_000_000 });
    await new Promise((r) => setTimeout(r, 0));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("what stays in the first download", () => {
  const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");

  it("Home, the add shift form, auth and landing are imported directly (no delay to first render, offline add works)", () => {
    for (const eager of ['import HomeTab from "./tabs/HomeTab"', 'import AddShiftForm from "./components/AddShiftForm"', 'import AuthScreen from "./components/AuthScreen"', 'import Landing from "./components/Landing"']) {
      expect(app).toContain(eager);
    }
  });

  it("the lazy screens are no longer imported directly", () => {
    for (const name of SCREEN_CHUNKS) expect(app).not.toMatch(new RegExp(`^import ${name} from`, "m"));
  });
});
