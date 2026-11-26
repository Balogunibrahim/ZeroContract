// The app reuses the web app's business logic (decision D1). These tests
// prove the bridge loads in React Native tooling, that signup sends exactly
// the consent the database requires (D6), and that shared modules stay free
// of web only APIs.
import { readFileSync } from "fs";
import { dirname, join, resolve } from "path";
import * as shared from "@/shared";

const WEB_SRC = join(__dirname, "../../src");

describe("shared business logic", () => {
  it("loads the web modules", () => {
    expect(typeof shared.estimatePayPeriod).toBe("function");
    expect(typeof shared.validateShift).toBe("function");
    expect(shared.formatAmount(1234.5)).toBe("£1,234.50");
  });

  it("signup sends the consent and policy version the database checks", () => {
    expect(shared.PRIVACY_POLICY_VERSION).toBe("2026-10");
    expect(shared.signupMetadata({ firstName: "Ada", taxRegion: "scotland" })).toMatchObject({
      first_name: "Ada",
      tax_region: "scotland",
      privacy_consent: true,
      privacy_policy_version: "2026-10",
    });
  });

  it("validates a shift with the web rules", () => {
    const { errors } = shared.validateShift({ date: "", start: "09:00", end: "17:00", rate: "12.50" });
    expect(Object.keys(errors)).toContain("date");
  });

  // Every file the bridge reaches, following relative imports.
  function reachable(): Map<string, string> {
    const seen = new Map<string, string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      const src = readFileSync(file, "utf8");
      seen.set(file, src);
      for (const m of src.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
        let target = resolve(dirname(file), m[1]!);
        if (!target.endsWith(".js")) target += ".js";
        visit(target);
      }
    };
    for (const rel of shared.SHARED_MODULES) visit(join(WEB_SRC, rel));
    return seen;
  }

  it("imports no React and no packages except Supabase types", () => {
    for (const [file, src] of reachable()) {
      const pkgs = [...src.matchAll(/from\s+"([^."][^"]*)"/g)].map((m) => m[1]);
      expect([file.replace(WEB_SRC, "src"), pkgs]).toEqual([file.replace(WEB_SRC, "src"), []]);
    }
  });

  it("uses browser storage only in the two known places, never at load time", () => {
    // authService's clearLocalUserData defaults to browser storage and the
    // sign out helpers clear the web's IndexedDB queue; the app does not
    // export or call those. Anything new must be reviewed before sharing.
    const allowed = new Set(["src/services/authService.js", "src/lib/offline/pendingShifts.js"]);
    const browser = /\b(window|document|localStorage|sessionStorage|navigator|indexedDB)\b/;
    for (const [file, src] of reachable()) {
      const rel = file.replace(WEB_SRC, "src");
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      if (!allowed.has(rel)) expect([rel, browser.test(code)]).toEqual([rel, false]);
    }
  });
});
