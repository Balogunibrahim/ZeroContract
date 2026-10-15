// ZC 141: the automated part of the release checklist.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { scanForSecrets, taxYearCoverage, migrationsWithoutRollback, undocumented, envNamesIn } from "../../scripts/releaseChecks.js";
import { TAX_YEARS } from "../../src/lib/tax.js";
import { ROOT, readText } from "../helpers/paths.js";

const root = ROOT;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jwt = (payload) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.c2lnbmF0dXJlc2lnbmF0dXJl`;

describe("secret scan", () => {
  it("finds server secrets", () => {
    const text = [
      `const a="sk_live_${"a".repeat(24)}"`,
      `const b="whsec_${"b".repeat(24)}"`,
      `const c="sk-proj-${"c".repeat(30)}"`,
      `const d="sb_secret_${"d".repeat(20)}"`,
      `fetch(x,{headers:{k:"${jwt({ role: "service_role", iss: "supabase" })}"}})`,
      `env.SUPABASE_SERVICE_ROLE_KEY`,
    ].join("\n");
    expect(scanForSecrets(text).map((f) => f.name).sort()).toEqual([
      "OpenAI key", "Stripe secret key", "Stripe webhook secret", "Supabase secret key", "Supabase service role JWT", "server only env name",
    ]);
  });
  it("allows public keys: publishable key, anon JWT, VAPID public key", () => {
    const text = `const k="sb_publishable_kTlDNmur__vRGCes4ZwXkw_HPIsQ5KS"; const a="${jwt({ role: "anon" })}"; const v="BJNj099MTrEJ8uwgo5wACot2XKiaQPjda8EPfLDouL216qBgCxTYNvujTB8EAUDPy-75ySZExlSzefwX_lOMCI0";`;
    expect(scanForSecrets(text)).toEqual([]);
  });
  it("never prints the whole secret", () => {
    const [hit] = scanForSecrets(`sk_live_${"z".repeat(30)}`);
    expect(hit.sample.length).toBeLessThan(16);
  });
});

describe("tax rates coverage", () => {
  const years = { "2026-27": { startsOn: "2026-04-06", endsOn: "2027-04-05" } };
  it("ok well inside the year, warns in the last 60 days, fails after", () => {
    expect(taxYearCoverage(years, "2026-10-08").status).toBe("ok");
    expect(taxYearCoverage(years, "2027-02-10")).toMatchObject({ status: "warn" });
    expect(taxYearCoverage(years, "2027-04-06")).toMatchObject({ status: "fail" });
    expect(taxYearCoverage(years, "2027-04-06").message).toContain("src/lib/tax.js");
  });
  it("the real table covers today", () => {
    expect(taxYearCoverage(TAX_YEARS, new Date().toISOString().slice(0, 10)).status).not.toBe("fail");
  });
});

describe("migrations need rollbacks", () => {
  it("flags a migration without one", () => {
    expect(migrationsWithoutRollback(["1_a.sql", "2_b.sql"], ["1_a.down.sql"])).toEqual(["2_b"]);
  });
  it("exempts only the historical migrations from before the rule", () => {
    expect(migrationsWithoutRollback(["20260720194509_old.sql", "20261006170000_new.sql"], [])).toEqual(["20261006170000_new"]);
  });
  it("the repo's migrations all have rollbacks", () => {
    expect(migrationsWithoutRollback(readdirSync(join(root, "supabase/migrations")), readdirSync(join(root, "supabase/rollbacks")).filter((f) => f.endsWith(".down.sql")))).toEqual([]);
  });
});

describe("the checklist covers every function and secret", () => {
  const checklist = readText(join(root, "docs/release/checklist.md"));
  const fnDir = join(root, "supabase/functions");
  const functions = readdirSync(fnDir).filter((d) => !d.startsWith("_") && statSync(join(fnDir, d)).isDirectory());
  const sources = [];
  const walk = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".ts")) sources.push(readFileSync(p, "utf8")); });
  walk(fnDir);

  it("every Edge Function is in the table", () => {
    expect(functions.length).toBeGreaterThanOrEqual(6);
    expect(undocumented(functions, checklist)).toEqual([]);
  });
  it("every secret the functions read is listed", () => {
    const names = envNamesIn(sources);
    expect(names).toContain("REMINDERS_CRON_SECRET");
    expect(undocumented(names, checklist)).toEqual([]);
  });
  it("covers every area the ticket asks for", () => {
    for (const area of ["Database", "RLS", "Storage", "Auth", "Stripe", "Edge Functions", "Environment variables", "Build", "PWA", "Error monitoring", "Accessibility", "Responsive QA", "Financial calculation tests"]) {
      expect(checklist, area).toMatch(new RegExp(`## \\d+\\. ${area}\\n`));
      expect(checklist, `${area} sign off`).toMatch(new RegExp(`\\| ${area} \\| \\| \\| \\|`));
    }
  });
  it("lists every audit item for a decision", () => {
    for (const id of ["B1", "B2", "D1", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]) expect(checklist).toMatch(new RegExp(`\\| ${id} `));
  });
  it("detects an undocumented item", () => {
    expect(undocumented(["new-function"], checklist)).toEqual(["new-function"]);
  });
});

describe("the runner", () => {
  const script = readFileSync(join(root, "scripts/release-check.js"), "utf8");
  it("is wired as npm run release:check and never deploys or touches production", () => {
    expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts["release:check"]).toBe("node scripts/release-check.js");
    expect(script).not.toMatch(/functions deploy|db push|apply_migration|supabase secrets set|vercel --prod/);
  });
  it("fails the run when any check fails", () => {
    expect(script).toMatch(/process\.exit\(fails \? 1 : 0\)/);
  });
});
