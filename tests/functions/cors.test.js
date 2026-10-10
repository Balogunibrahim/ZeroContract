// Audit S8: explicit CORS allowlist instead of "*" on the browser functions.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { allowedOrigins, isAllowedOrigin, corsHeaders, withCors, DEFAULT_ALLOWED_ORIGINS } from "../../supabase/functions/_shared/cors.ts";
import { json } from "../../supabase/functions/_shared/http.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const FN = join(ROOT, "supabase/functions");
const list = allowedOrigins();
const handler = withCors(async () => json({ ok: true }), list);
const req = (method, origin, extra = {}) =>
  new Request("https://x.supabase.co/functions/v1/zero", { method, headers: { ...(origin ? { Origin: origin } : {}), ...extra }, body: method === "POST" ? "{}" : undefined });

describe("S8: allowlist", () => {
  it("allows production, its apex, local dev and this project's Vercel previews", () => {
    for (const o of ["https://www.zerocontract.io", "https://zerocontract.io", "http://localhost:5173", "http://localhost:4173", "https://zero-contract-git-fix-email-dark-mode-balooo.vercel.app", "https://zero-contract-abc123-balooo.vercel.app"]) {
      expect(isAllowedOrigin(o, list), o).toBe(true);
    }
  });

  it("rejects everything else", () => {
    for (const o of ["https://evil.example", "https://zerocontract.io.evil.example", "http://www.zerocontract.io", "https://zero-contract-git-x-someoneelse.vercel.app", "https://www.zerocontract.io.vercel.app", "null", "", null]) {
      expect(isAllowedOrigin(o, list), String(o)).toBe(false);
    }
  });

  it("CORS_ALLOWED_ORIGINS replaces the defaults when set", () => {
    expect(allowedOrigins("https://a.test, https://b.test/")).toEqual(["https://a.test", "https://b.test"]);
    expect(allowedOrigins("")).toEqual([...DEFAULT_ALLOWED_ORIGINS]);
  });

  it("never returns a wildcard", () => {
    for (const o of ["https://www.zerocontract.io", "https://evil.example", null]) {
      expect(corsHeaders(o, list)["Access-Control-Allow-Origin"]).not.toBe("*");
    }
  });
});

describe("S8: preflight and responses", () => {
  it("answers an allowed preflight with 204 and the headers supabase-js needs", async () => {
    const res = await handler(req("OPTIONS", "https://www.zerocontract.io"));
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://www.zerocontract.io");
    for (const h of ["authorization", "x-client-info", "apikey", "content-type"]) expect(res.headers.get("Access-Control-Allow-Headers")).toContain(h);
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(res.headers.get("Vary")).toBe("Origin");
  });

  it("refuses a preflight from another site with 403 and no allow header", async () => {
    const res = await handler(req("OPTIONS", "https://evil.example"));
    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("echoes the allowed origin on a normal response and keeps the body and status", async () => {
    const res = await handler(req("POST", "https://www.zerocontract.io"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://www.zerocontract.io");
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("still serves requests with no Origin (servers, curl), just without CORS headers", async () => {
    const res = await handler(req("POST", null));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("strips a wildcard a handler might set", async () => {
    const h = withCors(async () => new Response("x", { headers: { "Access-Control-Allow-Origin": "*" } }), list);
    expect((await h(req("POST", "https://evil.example"))).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("does not replace authentication: the handler still decides", async () => {
    const h = withCors(async (r) => (r.headers.get("Authorization") ? json({ ok: true }) : json({ error: "unauthenticated" }, 401)), list);
    expect((await h(req("POST", "https://www.zerocontract.io"))).status).toBe(401);
  });
});

describe("S8: which functions use it", () => {
  const fns = readdirSync(FN).filter((d) => !d.startsWith("_") && statSync(join(FN, d)).isDirectory());
  const src = (d) => readFileSync(join(FN, d, "index.ts"), "utf8");
  const calledFromApp = new Set();
  const walk = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.jsx?$/.test(n)) for (const m of readFileSync(p, "utf8").matchAll(/functions\.invoke\(\s*"([a-z-]+)"/g)) calledFromApp.add(m[1]); });
  walk(join(ROOT, "src"));

  it("every function the app calls is served with the allowlist", () => {
    expect([...calledFromApp].sort()).toEqual(["billing-portal", "create-checkout", "delete-account", "parse-payslip", "zero"]);
    for (const f of calledFromApp) expect(src(f), f).toMatch(/serveBrowser\(/);
  });

  it("server to server functions send no CORS headers", () => {
    for (const f of ["stripe-webhook", "send-reminders"]) {
      expect(fns).toContain(f);
      expect(src(f)).not.toMatch(/serveBrowser|Access-Control/);
    }
  });

  it("no function source contains a wildcard origin", () => {
    const all = [];
    const w = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) w(p); else if (n.endsWith(".ts")) all.push([p, readFileSync(p, "utf8")]); });
    w(FN);
    for (const [p, s] of all) expect(s, p).not.toMatch(/Access-Control-Allow-Origin["']?\s*:\s*["']\*/);
  });
});
