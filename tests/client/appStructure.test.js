// ZC 010: App.jsx is orchestration only. Feature logic lives behind hooks
// and services, and money figures come only from the finance engine.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const imports = [...app.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);

describe("App.jsx is orchestration only", () => {
  it("doesn't import the finance engine or the data services (except sign out)", () => {
    expect(imports.filter((i) => i.includes("lib/finance"))).toEqual([]);
    expect(imports.filter((i) => i.includes("services/"))).toEqual(["./services/authService"]);
    expect(app).not.toMatch(/from\("|\.rpc\(|functions\.invoke/);
  });

  it("gets its state from the feature hooks", () => {
    for (const hook of ["useAuth", "useIdleSignOut", "useShiftData", "useShiftEditor", "useProfile", "useAppearance", "useBilling", "useLedger", "useNotice", "useOnlineStatus"]) {
      expect(app, hook).toMatch(new RegExp(`\\b${hook}\\(`));
    }
  });

  it("has no effects or timers of its own beyond the page title", () => {
    expect((app.match(/useEffect\(/g) || []).length).toBe(1);
    expect(app).toMatch(/document\.title = documentTitle\(activeTab\)/);
    expect(app).not.toMatch(/setTimeout|setInterval|addEventListener/);
  });

  it("stays small", () => {
    expect(app.split("\n").length).toBeLessThan(300);
  });
});

describe("feature folders", () => {
  it("each feature hook lives in its folder", () => {
    for (const p of [
      "src/features/auth/useAuth.js",
      "src/features/auth/useIdleSignOut.js",
      "src/features/shifts/useShiftData.js",
      "src/features/shifts/useShiftEditor.js",
      "src/features/profile/useProfile.js",
      "src/features/profile/useAppearance.js",
      "src/features/billing/useBilling.js",
      "src/features/money/useLedger.js",
      "src/app/useNotice.js",
      "src/app/useOnlineStatus.js",
    ]) expect(existsSync(new URL(`../../${p}`, import.meta.url)), p).toBe(true);
  });

  it("the ledger only derives figures from the finance engine", () => {
    const ledger = read("src/features/money/useLedger.js");
    expect(ledger).toMatch(/from "\.\.\/\.\.\/lib\/finance\/shifts"/);
    expect(ledger).toMatch(/from "\.\.\/\.\.\/lib\/finance\/tax"/);
    // no arithmetic on money in the hook itself
    expect(ledger).not.toMatch(/\*\s*\d|\brate\s*\*|hours\s*\*/);
  });
});
