// The Confirm signup email template (docs/email/confirm-signup.html) is pasted
// into Supabase by hand. These checks keep it safe to paste: the confirmation
// link intact, the name optional, and nothing email clients block or strip.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const html = readFileSync(join(ROOT, "docs/email/confirm-signup.html"), "utf8");
const readme = readFileSync(join(ROOT, "docs/email/README.md"), "utf8");
const withoutComments = html.replace(/<!--[\s\S]*?-->/g, ""); // what Go html/template sends

describe("confirm signup email: Supabase variables", () => {
  it("the button links to {{ .ConfirmationURL }}, unchanged", () => {
    const btn = withoutComments.match(/<a[^>]*href="([^"]*)"[^>]*>\s*Verify my email &rarr;\s*<\/a>/);
    expect(btn?.[1]).toBe("{{ .ConfirmationURL }}");
  });

  it("every link is the confirmation link; no other URLs to click", () => {
    const hrefs = [...withoutComments.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(2); // button and copy/paste fallback
    for (const h of hrefs) expect(h).toBe("{{ .ConfirmationURL }}");
  });

  it("uses only known Supabase variables, with balanced if/end", () => {
    const tags = [...html.matchAll(/{{\s*([^}]*?)\s*}}/g)].map((m) => m[1]);
    for (const t of tags) expect(["if .Data.first_name", "else", "end", ".ConfirmationURL", ".Data.first_name"]).toContain(t);
    expect(tags.filter((t) => t.startsWith("if ")).length).toBe(tags.filter((t) => t === "end").length);
  });

  it("only prints the name inside {{ if .Data.first_name }}, with a fallback headline", () => {
    const h1 = withoutComments.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/\s+/g, " ").trim();
    expect(h1).toBe("{{ if .Data.first_name }}Welcome to ZeroContract, {{ .Data.first_name }}{{ else }}Welcome to ZeroContract{{ end }}");
    expect(html.match(/{{ \.Data\.first_name }}/g)).toHaveLength(1);
  });
});

describe("confirm signup email: email safe", () => {
  it("has no scripts, external CSS, web fonts, CSS variables or forms", () => {
    for (const re of [/<script/i, /javascript:/i, /<link\b/i, /@import/i, /@font-face/i, /fonts\.googleapis/i, /var\(--/, /<form\b/i, /<iframe/i, /<video/i, /position\s*:\s*(absolute|fixed)/i]) {
      expect(html, String(re)).not.toMatch(re);
    }
  });

  it("works without Outlook conditional comments (Supabase strips them)", () => {
    expect(withoutComments).toMatch(/<table[^>]*width="600"[^>]*max-width:600px/);
    expect(withoutComments).toMatch(/mso-padding-alt/);
    expect(withoutComments).toContain("Verify my email &rarr;");
  });

  it("needs no images: one decorative logo with empty alt, served from the app", () => {
    const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toMatch(/src="https:\/\/www\.zerocontract\.io\/icon-192\.png"/);
    expect(imgs[0]).toMatch(/alt=""/);
    expect(imgs[0]).toMatch(/width="36"/);
    expect(existsSync(join(ROOT, "public/icon-192.png"))).toBe(true);
    expect(html).not.toMatch(/background(-image)?\s*:\s*url\(/i);
    expect(withoutComments).toMatch(/Zero<span style="color:#D8A84E;">Contract<\/span>/); // text wordmark
  });

  it("stays well under Gmail's 102KB clipping limit", () => {
    expect(new TextEncoder().encode(html).length).toBeLessThan(60_000);
  });

  it("has the preview text, the safety notice and the footer, and no invented social links", () => {
    expect(html).toMatch(/display:none[^>]*>\s*Your shifts, earnings and real hourly rate are waiting\./);
    expect(html).toContain("Didn&rsquo;t create a ZeroContract account?");
    expect(html).toContain("You can safely ignore this email.");
    expect(html).toContain("This email was sent to you because you created a ZeroContract account.");
    expect(html).toContain("&copy; 2026 ZeroContract. All rights reserved.");
    expect(html).not.toMatch(/facebook|twitter|instagram|linkedin|tiktok|x\.com/i);
  });

  it("shows no money figures in the product illustration", () => {
    expect(html.replace(/<style>[\s\S]*?<\/style>/, "")).not.toMatch(/&pound;\s*\d|£\s*\d/);
  });
});

describe("confirm signup email: documented for the dashboard", () => {
  it("README gives the exact subject and preview text", () => {
    expect(readme).toContain("`Welcome to ZeroContract. Verify your email`");
    expect(readme).toContain("`Your shifts, earnings and real hourly rate are waiting.`");
    expect(html).toContain("<title>Welcome to ZeroContract. Verify your email</title>");
  });
});
