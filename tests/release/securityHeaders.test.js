// Audit S3: security headers in vercel.json. The CSP is report only until it
// has been watched in production (docs/security/hardening.md); these checks
// keep it in step with what the app actually loads.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const config = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));
const global = config.headers.find((h) => h.source === "/(.*)");
const header = (k) => global.headers.find((h) => h.key.toLowerCase() === k.toLowerCase())?.value;
const csp = Object.fromEntries(
  header("Content-Security-Policy-Report-Only").split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]),
);

/** Does a CSP source list allow this origin? (host wildcards like https://*.google.com) */
function allows(list, origin) {
  const { protocol, host } = new URL(origin);
  return list.some((src) => {
    if (src === "'self'") return false;
    const m = src.match(/^(https?:|wss:)\/\/(\*\.)?(.+)$/);
    if (!m || m[1] !== protocol) return false;
    return m[2] ? host.endsWith(`.${m[3]}`) : host === m[3];
  });
}

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(jsx?|html)$/.test(n) ? [p] : [];
  });
}

describe("S3: vercel.json headers", () => {
  it("keeps the SPA rewrite and cache rules unchanged", () => {
    expect(config.rewrites).toEqual([{ source: "/((?!assets/)(?!.*\\.[A-Za-z0-9]+$).*)", destination: "/" }]);
    expect(config.headers.find((h) => h.source === "/assets/(.*)").headers[0].value).toBe("public, max-age=31536000, immutable");
  });

  it("sets the simple headers on every response", () => {
    expect(header("Strict-Transport-Security")).toMatch(/^max-age=\d{8,}/);
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Permissions-Policy")).toMatch(/camera=\(\)/);
    expect(header("Permissions-Policy")).toMatch(/geolocation=\(self\)/); // the weather card asks for location
  });

  it("sends the origin as referrer, which the Google Maps key restriction needs", () => {
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("never sets a header twice for the same path", () => {
    for (const rule of config.headers) {
      const keys = rule.headers.map((h) => h.key.toLowerCase());
      expect(new Set(keys).size, rule.source).toBe(keys.length);
    }
    const cacheKeys = config.headers.filter((r) => r.source !== "/(.*)").flatMap((r) => r.headers.map((h) => h.key.toLowerCase()));
    for (const k of global.headers.map((h) => h.key.toLowerCase())) expect(cacheKeys).not.toContain(k);
  });
});

describe("S3: content security policy (report only)", () => {
  it("is report only, so it can't break the live app before it's checked", () => {
    expect(header("Content-Security-Policy")).toBeUndefined();
  });

  it("allows no inline or eval scripts", () => {
    expect(csp["script-src"]).not.toContain("'unsafe-inline'");
    expect(csp["script-src"]).not.toContain("'unsafe-eval'");
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
  });

  it("allows everything the app fetches or loads", () => {
    const supabaseUrl = readFileSync(join(ROOT, "src/lib/supabaseClient.js"), "utf8").match(/https:\/\/[a-z0-9]+\.supabase\.co/)[0];
    expect(allows(csp["connect-src"], supabaseUrl)).toBe(true);
    expect(allows(csp["connect-src"], supabaseUrl.replace("https:", "wss:"))).toBe(true);
    expect(allows(csp["connect-src"], "https://api.open-meteo.com")).toBe(true);
    expect(allows(csp["script-src"], "https://maps.googleapis.com")).toBe(true);
    expect(allows(csp["style-src"], "https://fonts.googleapis.com")).toBe(true);
    expect(allows(csp["font-src"], "https://fonts.gstatic.com")).toBe(true);
    expect(csp["worker-src"]).toContain("'self'"); // service worker
  });

  it("includes Google's recommended Maps JavaScript API sources (so enforcing later won't break autocomplete)", () => {
    expect(csp["script-src"]).toEqual(expect.arrayContaining(["blob:", "https://*.googleapis.com", "https://*.gstatic.com", "https://*.google.com"]));
    expect(csp["img-src"]).toEqual(expect.arrayContaining(["data:", "blob:", "https://*.ggpht.com", "https://*.googleusercontent.com"]));
    expect(csp["connect-src"]).toEqual(expect.arrayContaining(["data:", "blob:"]));
    expect(csp["worker-src"]).toContain("blob:");
    expect(csp["frame-src"]).toContain("https://*.google.com");
  });

  it("does not allow the Vercel toolbar (vercel.live), which can appear on previews and on production for signed in Vercel users; decide before enforcing CSP", () => {
    expect(header("Content-Security-Policy-Report-Only")).not.toContain("vercel.live");
  });

  it("covers every external origin referenced in the client source", () => {
    const origins = new Set();
    for (const f of [...files(join(ROOT, "src")), join(ROOT, "index.html")]) {
      for (const m of readFileSync(f, "utf8").matchAll(/https:\/\/[a-z0-9.-]+\.[a-z]{2,}/g)) origins.add(m[0]);
    }
    const allSources = [...csp["connect-src"], ...csp["script-src"], ...csp["style-src"], ...csp["font-src"], ...csp["img-src"]];
    const missing = [...origins].filter((o) => !o.includes("w3.org") && !allows(allSources, o));
    expect(missing).toEqual([]);
  });
});
