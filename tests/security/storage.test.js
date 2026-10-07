// ZC 111: payslips stay private. Zero Contract keeps no payslip files: the
// PDF goes to parse-payslip, is read in memory and is never stored, logged
// or cached. These guards fail if code is added that stores files or makes
// public links, so that change gets a security review (private bucket,
// owner scoped policies) instead of slipping in.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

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

const source = [...files(join(ROOT, "src"), [".js", ".jsx"]), ...files(join(ROOT, "supabase/functions"), [".ts"])];
const read = (p) => readFileSync(p, "utf8");

describe("ZC 111: no file storage", () => {
  it("no code uses Supabase Storage, uploads or public file links", () => {
    const hits = [];
    for (const p of source) {
      const s = read(p);
      for (const re of [/\.storage\b(?!\s*\.\s*(getItem|setItem|removeItem))/, /getPublicUrl\s*\(/, /createSignedUrl/, /\.upload\s*\(/, /storage\.buckets|storage\.objects/]) {
        if (re.test(s)) hits.push(`${relative(ROOT, p)}: ${re}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("no migration creates a storage bucket or storage policy", () => {
    const hits = files(join(ROOT, "supabase/migrations"), [".sql"]).filter((p) => /storage\.(buckets|objects)/i.test(read(p)));
    expect(hits.map((p) => relative(ROOT, p))).toEqual([]);
  });
});

describe("ZC 111: payslip PDFs are not kept", () => {
  const handler = read(join(ROOT, "supabase/functions/_shared/payslip.ts"));
  const entry = read(join(ROOT, "supabase/functions/parse-payslip/index.ts"));

  it("parse-payslip never writes to the database or storage", () => {
    for (const s of [handler, entry]) {
      expect(s).not.toMatch(/\.from\s*\(\s*["'`]/);
      expect(s).not.toMatch(/\.insert\s*\(|\.upsert\s*\(|\.rpc\s*\(/);
      expect(s).not.toMatch(/admin\b/);
    }
  });

  it("parse-payslip never logs the PDF, its text or the extracted figures", () => {
    const logs = [...handler.matchAll(/log\(([^)]*)\)/g), ...entry.matchAll(/console\.\w+\(([^)]*)\)/g)].map((m) => m[1]);
    expect(logs.length).toBeGreaterThan(0);
    for (const args of logs) expect(args).not.toMatch(/\b(pdf|bytes|text|content|fields|raw|body)\b/);
  });

  it("every payslip reply is marked no-store", () => {
    expect(handler).toMatch(/Cache-Control", "no-store"/);
    expect(handler).not.toMatch(/return json\(/); // all replies go through reply()
  });

  it("the service worker caches pages and fonts only, never API or function responses", () => {
    const cfg = read(join(ROOT, "vite.config.js"));
    const patterns = [...cfg.matchAll(/urlPattern:\s*([^\n]+)/g)].map((m) => m[1]);
    // ZC 120 added Google Fonts; nothing that carries user data.
    expect(patterns).toEqual([
      "({ request }) => request.mode === 'navigate',",
      "({ url }) => url.origin === 'https://fonts.googleapis.com',",
      "({ url }) => url.origin === 'https://fonts.gstatic.com',",
    ]);
    expect(cfg).not.toMatch(/supabase|functions\/v1/);
  });

  it("payslip results stay in memory on the device", () => {
    for (const p of ["src/components/PayslipChecker.jsx", "src/lib/payslipUpload.js", "src/lib/finance/discrepancy.js"]) {
      expect(read(join(ROOT, p)), p).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    }
  });
});
