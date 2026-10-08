// ZC 113: server only credentials never reach the browser. Account deletion
// needs the service role, so it lives in an Edge Function; these guards fail
// if admin calls or secrets ever find their way into client code or the
// built bundle.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { build } from "vite";
import { env } from "node:process";

const ROOT = new URL("../../", import.meta.url).pathname;

function files(dir, exts) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(p);
  }
  return out;
}

const SECRET_PATTERNS = [
  /SERVICE_ROLE/i,
  /service_role/,
  /sb_secret_/,
  /\bauth\.admin\b/,
  /\.admin\.deleteUser\b/,
  /STRIPE_SECRET_KEY|sk_live_|sk_test_|whsec_/,
  /OPENAI_API_KEY|sk-proj-/,
];

describe("ZC 113: no server credentials in client code", () => {
  it("src never mentions service role keys, secret keys or the Auth admin API", () => {
    const hits = [];
    for (const p of files(join(ROOT, "src"), [".js", ".jsx", ".ts", ".tsx"])) {
      const s = readFileSync(p, "utf8");
      for (const re of SECRET_PATTERNS) if (re.test(s)) hits.push(`${relative(ROOT, p)}: ${re}`);
    }
    expect(hits).toEqual([]);
  });

  it("the client only uses the publishable key", () => {
    const s = readFileSync(join(ROOT, "src/lib/supabaseClient.js"), "utf8");
    expect(s).toMatch(/sb_publishable_/);
  });

  it("the delete-account function keeps the service role on the server", () => {
    const fn = readFileSync(join(ROOT, "supabase/functions/delete-account/index.ts"), "utf8");
    const shared = readFileSync(join(ROOT, "supabase/functions/_shared/supabase.ts"), "utf8");
    expect(fn).toMatch(/admin\.auth\.admin\.deleteUser\(userId\)/);
    expect(shared).toMatch(/Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  });

  it("h. the built client bundle contains no secret, even with secrets in the build environment", async () => {
    const planted = {
      SUPABASE_SERVICE_ROLE_KEY: "eyJplanted.service.role",
      SUPABASE_SECRET_KEY: "sb_secret_plantedvalue",
      STRIPE_SECRET_KEY: "sk_live_plantedvalue",
    };
    const saved = {};
    for (const [k, v] of Object.entries(planted)) { saved[k] = env[k]; env[k] = v; }
    let code = "";
    try {
      const out = await build({ root: ROOT, logLevel: "silent", configFile: join(ROOT, "vite.config.js"), build: { write: false, emptyOutDir: false } });
      for (const bundle of [].concat(out)) {
        for (const chunk of bundle.output || []) code += chunk.type === "chunk" ? chunk.code : typeof chunk.source === "string" ? chunk.source : "";
      }
    } finally {
      for (const k of Object.keys(planted)) { if (saved[k] === undefined) delete env[k]; else env[k] = saved[k]; }
    }
    expect(code.length).toBeGreaterThan(10_000);
    for (const v of Object.values(planted)) expect(code).not.toContain(v);
    for (const re of [/sb_secret_/, /service_role/i, /SERVICE_ROLE_KEY/, /sk_live_/, /admin\.deleteUser/]) expect(code).not.toMatch(re);
    expect(code).toContain("delete-account"); // the client only calls the function by name
  }, 120_000);
});
