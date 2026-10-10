// Pure checks behind `npm run release:check` (ZC 141). No side effects, so
// they're unit tested (tests/release/releaseChecks.test.js). The runner is
// scripts/release-check.js; the full checklist is docs/release/checklist.md.

/** Strings that must never appear in the shipped client bundle. */
export const SECRET_PATTERNS = [
  { name: "Stripe secret key", re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9]{10,}/ },
  { name: "OpenAI key", re: /\bsk-(proj-)?[A-Za-z0-9_-]{20,}/ },
  { name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: "server only env name", re: /SUPABASE_SERVICE_ROLE_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|OPENAI_API_KEY|VAPID_PRIVATE_KEY|REMINDERS_CRON_SECRET/ },
];

/** Decode a JWT payload, or null. */
function jwtPayload(token) {
  try {
    const part = token.split(".")[1];
    return JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  } catch {
    return null; // not a JWT: nothing to check
  }
}

/** Find secrets in bundle text. Returns [{ name, sample }]. */
export function scanForSecrets(text) {
  const found = [];
  for (const { name, re } of SECRET_PATTERNS) {
    const m = text.match(re);
    if (m) found.push({ name, sample: `${m[0].slice(0, 12)}…` });
  }
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    const p = jwtPayload(m[0]);
    if (p?.role === "service_role") found.push({ name: "Supabase service role JWT", sample: `${m[0].slice(0, 12)}…` });
  }
  return found;
}

/**
 * Do the tax rates cover today, with warning before they run out?
 * Returns { status: "ok" | "warn" | "fail", message }.
 */
export function taxYearCoverage(taxYears, today, warnDays = 60) {
  const ends = Object.values(taxYears).map((y) => y.endsOn).sort();
  const covered = Object.values(taxYears).some((y) => today >= y.startsOn && today <= y.endsOn);
  const lastEnd = ends[ends.length - 1];
  if (!covered) return { status: "fail", message: `No tax rates for ${today}. The latest year ends ${lastEnd}. Add the new year's rates to src/lib/tax.js.` };
  const daysLeft = Math.round((Date.parse(`${lastEnd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (daysLeft <= warnDays) return { status: "warn", message: `Tax rates run out on ${lastEnd} (${daysLeft} days). Add the next year's rates soon.` };
  return { status: "ok", message: `Tax rates cover today; the latest year ends ${lastEnd}.` };
}

// Migrations from before the rollback rule (ZC 101). They were reconstructed
// from production's history for audit S4 and are already applied; a rollback
// for them would drop live columns, so none is written.
export const PRE_ROLLBACK_RULE = "20261006170000";

/** Every migration needs a matching rollback. Returns the migrations without one. */
export function migrationsWithoutRollback(migrations, rollbacks) {
  const have = new Set(rollbacks.map((r) => r.replace(/\.down\.sql$/, "")));
  return migrations
    .filter((m) => m.endsWith(".sql"))
    .map((m) => m.replace(/\.sql$/, ""))
    .filter((m) => !(/^\d{14}_/.test(m) && m.slice(0, 14) < PRE_ROLLBACK_RULE))
    .filter((m) => !have.has(m));
}

/** Items (function names, env names) the checklist doesn't mention. */
export function undocumented(items, checklistText) {
  return [...new Set(items)].filter((i) => !checklistText.includes(`\`${i}\``));
}

/** Env names read by the Edge Functions. */
export function envNamesIn(sources) {
  const out = new Set();
  for (const s of sources) for (const m of s.matchAll(/Deno\.env\.get\("([A-Z0-9_]+)"\)/g)) out.add(m[1]);
  return [...out].sort();
}
