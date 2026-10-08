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
    const btn = withoutComments.match(/<a[^>]*href="([^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*Verify my email &rarr;(?:(?!<\/a>)[\s\S])*<\/a>/);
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
    expect(imgs[0]).toMatch(/width="40"/);
    expect(existsSync(join(ROOT, "public/icon-192.png"))).toBe(true);
    expect(html).not.toMatch(/background(-image)?\s*:\s*url\(/i);
    expect(withoutComments).toMatch(/color:#FFFFFF;">Zero<\/span><\/span><span style="color:#5FE3A9;">Contract<\/span>/); // text wordmark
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

// ---- Dark mode (fix for Gmail iOS dark mode, 8 Oct 2026) -------------------

const css = html.match(/<style>([\s\S]*?)<\/style>/g).join("\n");
const darkBlock = css.match(/@media \(prefers-color-scheme: dark\) \{([\s\S]*?)\n {2}\}/)[1];

describe("confirm signup email: designed light and dark states", () => {
  it("declares light and dark support", () => {
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('<meta name="supported-color-schemes" content="light dark">');
  });

  it("light mode: cream outer, white panel, forest header, green CTA with white text", () => {
    expect(html).toMatch(/<body[^>]*bgcolor="#F7F5EF"/);
    expect(html).toMatch(/class="dm-panel"[^>]*bgcolor="#FFFFFF"/);
    expect(html).toMatch(/bgcolor="#09261F"/);
    expect(html).toMatch(/class="dm-cta"[^>]*bgcolor="#0E342B"/);
    expect(html).toMatch(/<h1[^>]*color:#18201D/);
  });

  it("dark mode uses the agreed palette", () => {
    for (const [cls, rule] of [
      ["dm-outer", "background-color: #101513"],
      ["dm-panel", "background-color: #17211E"],
      ["dm-h", "color: #FFFFFF"],
      ["dm-text", "color: #C7D0CC"],
      ["dm-muted", "color: #9AA7A2"],
      ["dm-cta", "background-color: #19A878"],
    ]) expect(darkBlock).toContain(`.${cls} { ${rule} !important; }`);
  });

  it("covers Outlook.com dark mode too", () => {
    expect(css).toContain("[data-ogsb] .dm-panel { background-color: #17211E !important; }");
    expect(css).toContain("[data-ogsc] .dm-h { color: #FFFFFF !important; }");
    expect(css).toContain("[data-ogsb] .dm-cta { background-color: #19A878 !important; }");
  });

  it("the CTA text is always white, never recoloured by dark mode", () => {
    const a = withoutComments.match(/<a class="zc-btn dm-cta"[^>]*>([\s\S]*?)<\/a>/);
    expect(a[0]).toMatch(/color:#FFFFFF/);
    expect(a[1]).toMatch(/class="gm-screen"[\s\S]*class="gm-diff"[^>]*color:#FFFFFF[^>]*>Verify my email &rarr;/);
    expect(css).not.toMatch(/\.dm-cta \{[^}]*(?<!-)color:/); // dark mode only changes its background
  });

  it("keeps white text white in Gmail iOS dark mode (blend fix scoped to Gmail)", () => {
    expect(html).toMatch(/<body class="body /);
    expect(css).toContain("u + .body .gm-screen { background-color: #000000; mix-blend-mode: screen; }");
    expect(css).toContain("u + .body .gm-diff { background-color: #000000; mix-blend-mode: difference; }");
  });

  it("header is just the logo: no tagline or VERIFY label to collide with it", () => {
    const header = html.match(/===== HEADER[\s\S]*?Gold divider/)[0];
    expect(header).not.toMatch(/Track your shifts, earnings/);
    expect(withoutComments).not.toMatch(/>\s*Verify your email\s*</i);
    expect(header).toContain("#5FE3A9"); // bright green "Contract" on the dark header
  });
});
