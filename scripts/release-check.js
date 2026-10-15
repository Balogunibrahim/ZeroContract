// Repeatable release checks (ZC 141): `npm run release:check`.
// Runs everything that can be checked from the repo; the manual items
// (dashboard settings, live database, device QA) are in
// docs/release/checklist.md. Exits non zero when any check fails.
// Read only: it never deploys or touches production.
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanForSecrets, taxYearCoverage, migrationsWithoutRollback, undocumented, envNamesIn } from "./releaseChecks.js";
import { TAX_YEARS } from "../src/lib/tax.js";

// fileURLToPath, not URL.pathname: pathname is not a valid path on Windows.
const root = fileURLToPath(new URL("..", import.meta.url));
const results = [];
const record = (status, area, message) => { results.push({ status, area, message }); console.log(`${status.padEnd(4)} ${area}: ${message}`); };
const run = (cmd) => execSync(cmd, { cwd: root, stdio: "pipe", encoding: "utf8" });
const step = (area, cmd, okMessage) => {
  try { run(cmd); record("PASS", area, okMessage); } catch (e) { record("FAIL", area, `${cmd} failed\n${String(e.stdout || "").slice(-1500)}${String(e.stderr || "").slice(-800)}`); }
};
const today = new Date().toISOString().slice(0, 10);

// Source control
try {
  const branch = run("git rev-parse --abbrev-ref HEAD").trim();
  const dirty = run("git status --porcelain").trim();
  record(branch === "main" ? "PASS" : "WARN", "Git", `on ${branch}${branch === "main" ? "" : " (releases go from main)"}`);
  record(dirty ? "WARN" : "PASS", "Git", dirty ? "uncommitted changes present" : "working tree clean");
} catch { record("WARN", "Git", "not a git checkout"); }

// Build, lint and tests (includes RLS, storage, financial calculation, offline and accessibility tests)
step("Lint", "npm run lint -- --max-warnings 0", "0 warnings");
step("Tests", "npm test", "all tests pass (finance, RLS, storage, functions, UI)");
step("Build", "npm run build", "production build OK");

// Client bundle: no secrets
const dist = join(root, "dist");
if (existsSync(dist)) {
  const files = readdirSync(join(dist, "assets")).map((f) => join(dist, "assets", f)).concat(["index.html", "sw.js"].map((f) => join(dist, f)).filter(existsSync));
  const hits = files.flatMap((f) => scanForSecrets(readFileSync(f, "utf8")).map((h) => `${h.name} in ${f.replace(root, "")}`));
  record(hits.length ? "FAIL" : "PASS", "Environment variables", hits.length ? `secrets in the client bundle: ${hits.join("; ")}` : "no server secrets in the client bundle");

  // PWA output
  const need = ["sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
  const missing = need.filter((f) => !existsSync(join(dist, f)));
  record(missing.length ? "FAIL" : "PASS", "PWA", missing.length ? `missing from dist: ${missing.join(", ")}` : "service worker, manifest and icons built");
  const js = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js")).map((f) => statSync(join(dist, "assets", f)).size);
  const biggest = Math.max(...js);
  record(biggest > 900 * 1024 ? "WARN" : "PASS", "Build", `largest JS file ${(biggest / 1024).toFixed(0)} KB`);
}

// Financial calculations: rates cover today
const tax = taxYearCoverage(TAX_YEARS, today);
record({ ok: "PASS", warn: "WARN", fail: "FAIL" }[tax.status], "Financial calculations", tax.message);

// Database: every migration has a rollback
const migrations = readdirSync(join(root, "supabase/migrations"));
const rollbacks = readdirSync(join(root, "supabase/rollbacks")).filter((f) => f.endsWith(".down.sql"));
const noRollback = migrationsWithoutRollback(migrations, rollbacks);
record(noRollback.length ? "FAIL" : "PASS", "Database", noRollback.length ? `no rollback for: ${noRollback.join(", ")}` : `${migrations.length} migrations, each with a rollback (historical ones before ZC 101 exempt)`);

// Edge Functions and their env vars are all in the checklist
const checklist = readFileSync(join(root, "docs/release/checklist.md"), "utf8");
const fnDir = join(root, "supabase/functions");
const functions = readdirSync(fnDir).filter((d) => !d.startsWith("_") && statSync(join(fnDir, d)).isDirectory());
const fnMissing = undocumented(functions, checklist);
record(fnMissing.length ? "FAIL" : "PASS", "Edge Functions", fnMissing.length ? `not in the checklist: ${fnMissing.join(", ")}` : `${functions.length} functions documented`);
const sources = [];
const walk = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".ts")) sources.push(readFileSync(p, "utf8")); });
walk(fnDir);
const envMissing = undocumented(envNamesIn(sources), checklist);
record(envMissing.length ? "FAIL" : "PASS", "Environment variables", envMissing.length ? `not in the checklist: ${envMissing.join(", ")}` : "every function secret is documented");

// Dependencies
try { run("npm audit --omit=dev --audit-level=high"); record("PASS", "Dependencies", "no high or critical advisories in production dependencies"); }
catch (e) { record(/ENOTFOUND|EAI_AGAIN|network/i.test(String(e.stderr)) ? "WARN" : "FAIL", "Dependencies", "npm audit reported issues or couldn't run"); }

const fails = results.filter((r) => r.status === "FAIL").length;
const warns = results.filter((r) => r.status === "WARN").length;
console.log(`\n${fails ? "NOT READY" : "Automated checks passed"}: ${fails} failed, ${warns} warnings. Now work through the manual items in docs/release/checklist.md.`);
process.exit(fails ? 1 : 0);
