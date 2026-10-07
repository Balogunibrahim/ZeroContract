// ZC 120: PWA manifest, caching, hosting rules and update behaviour.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createUpdateReloader, userIsBusy } from "../../src/lib/swUpdate.js";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("applying an update", () => {
  it("the first install doesn't reload a page that was just loaded", () => {
    const reload = vi.fn();
    const r = createUpdateReloader({ hadController: false, isBusy: () => false, reload });
    r.onControllerChange();
    expect(reload).not.toHaveBeenCalled();
  });

  it("a new version reloads straight away when the user isn't busy, once", () => {
    const reload = vi.fn();
    const r = createUpdateReloader({ hadController: true, isBusy: () => false, reload });
    r.onControllerChange();
    r.onControllerChange();
    r.onHidden();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("waits while a form or dialog is open, then reloads when the app is hidden", () => {
    const reload = vi.fn();
    const r = createUpdateReloader({ hadController: true, isBusy: () => true, reload });
    r.onControllerChange();
    expect(reload).not.toHaveBeenCalled();
    expect(r.pending).toBe(true);
    r.onHidden();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("hiding the app with no update waiting does nothing", () => {
    const reload = vi.fn();
    createUpdateReloader({ hadController: true, isBusy: () => false, reload }).onHidden();
    expect(reload).not.toHaveBeenCalled();
  });

  it("busy means typing in a field or a dialog being open", () => {
    const doc = (tag, dialog = false) => ({ activeElement: tag ? { tagName: tag } : null, querySelector: () => (dialog ? {} : null) });
    expect(userIsBusy(doc("INPUT"))).toBe(true);
    expect(userIsBusy(doc("TEXTAREA"))).toBe(true);
    expect(userIsBusy(doc("SELECT"))).toBe(true);
    expect(userIsBusy(doc("BUTTON", true))).toBe(true);
    expect(userIsBusy(doc("BODY"))).toBe(false);
    expect(userIsBusy(undefined)).toBe(false);
  });

  it("main.jsx uses it instead of reloading on every controller change", () => {
    const main = read("src/main.jsx");
    expect(main).toMatch(/createUpdateReloader\(/);
    expect(main).toMatch(/hadController: !!navigator\.serviceWorker\.controller/);
    expect(main).toMatch(/else reloader\.onHidden\(\)/);
    expect(main).not.toMatch(/controllerchange', \(\) => \{\s*if \(refreshing\)/);
  });
});

describe("service worker caching", () => {
  const cfg = read("vite.config.js");

  it("pages are network first with the precached page as the offline fallback", () => {
    expect(cfg).toMatch(/navigateFallback: null/);
    expect(cfg).toMatch(/handler: 'NetworkFirst'[\s\S]*precacheFallback: \{ fallbackURL: 'index.html' \}/);
  });

  it("old caches are cleaned up and new versions take over", () => {
    expect(cfg).toMatch(/cleanupOutdatedCaches: true/);
    expect(cfg).toMatch(/skipWaiting: true/);
    expect(cfg).toMatch(/clientsClaim: true/);
  });

  it("only pages and Google Fonts are cached at runtime, never API or Supabase responses", () => {
    const patterns = [...cfg.matchAll(/urlPattern:\s*([^\n]+)/g)].map((m) => m[1].trim());
    expect(patterns).toEqual([
      "({ request }) => request.mode === 'navigate',",
      "({ url }) => url.origin === 'https://fonts.googleapis.com',",
      "({ url }) => url.origin === 'https://fonts.gstatic.com',",
    ]);
    expect(cfg).not.toMatch(/supabase|functions\/v1/);
  });
});

describe("manifest and icons", () => {
  const cfg = read("vite.config.js");
  const html = read("index.html");

  it("has the fields browsers need to install it", () => {
    for (const f of ["id: '/'", "name: 'Zero Contract'", "short_name:", "start_url: '/'", "display: 'standalone'", "theme_color:", "background_color:"]) expect(cfg).toContain(f);
    expect(cfg).toMatch(/src: 'icon-192.png',\s*sizes: '192x192'/);
    expect(cfg).toMatch(/src: 'icon-512.png',\s*sizes: '512x512'/);
    expect(cfg).toMatch(/purpose: 'maskable'/);
  });

  it("iOS gets a home screen icon", () => {
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
    const png = readFileSync(new URL("../../public/apple-touch-icon.png", import.meta.url));
    expect(png.readUInt32BE(16)).toBe(180);
    expect(png.readUInt32BE(20)).toBe(180);
  });
});

describe("hosting (vercel.json)", () => {
  const v = JSON.parse(read("vercel.json"));
  const rewrite = new RegExp(`^${v.rewrites[0].source}$`);

  it("app routes fall back to the app", () => {
    for (const p of ["/", "/money", "/work/123", "/?checkout=success".split("?")[0]]) expect(rewrite.test(p), p).toBe(true);
  });

  it("missing files are not answered with the app page (a stale asset gets a 404, not HTML)", () => {
    for (const p of ["/assets/index-OLD.js", "/assets/index-OLD.css", "/sw.js", "/icon-192.png", "/manifest.webmanifest", "/workbox-abc.js"]) expect(rewrite.test(p), p).toBe(false);
  });

  it("hashed assets are cached for good; the service worker and manifest are always revalidated", () => {
    const rule = (value) => v.headers.find((x) => x.headers[0].value === value);
    const immutable = new RegExp(`^(?:${rule("public, max-age=31536000, immutable").source})$`);
    const revalidate = new RegExp(`^(?:${rule("public, max-age=0, must-revalidate").source})$`);
    expect(immutable.test("/assets/index-C9-0mtPu.js")).toBe(true);
    for (const p of ["/sw.js", "/registerSW.js", "/push-sw.js", "/workbox-e4022e15.js", "/manifest.webmanifest", "/index.html"]) expect(revalidate.test(p), p).toBe(true);
    for (const p of ["/swXjs", "/assets/index.js", "/icon-192.png"]) expect(revalidate.test(p), p).toBe(false);
  });

  // Vercel's route syntax (path-to-regexp) rejects a capturing group inside
  // another group, e.g. "/(a|workbox-(.*).js)". That broke the PR #27 deploy.
  it("no source pattern nests a capturing group", () => {
    const nested = (src) => {
      let depth = 0;
      for (let i = 0; i < src.length; i++) {
        if (src[i] === "\\") { i++; continue; }
        if (src[i] === "(") {
          if (depth > 0 && src[i + 1] !== "?") return true;
          depth++;
        } else if (src[i] === ")") depth--;
      }
      return false;
    };
    for (const r of [...v.rewrites, ...v.headers]) expect(nested(r.source), r.source).toBe(false);
    expect(nested("/(sw.js|workbox-(.*).js)")).toBe(true); // the guard itself works
  });

});
