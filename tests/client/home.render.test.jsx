// ZC 040: Home renders the spec hierarchy from real shift data.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import HomeTab from "../../src/tabs/HomeTab.jsx";
import { enrichShifts } from "../../src/lib/finance/shifts.js";

const NOW = new Date("2026-10-07T08:00:00Z"); // Wed 7 Oct, 09:00 BST
const noop = () => {};
const render = (shifts, extra = {}) =>
  renderToStaticMarkup(<HomeTab firstName="Baloo" shifts={enrichShifts(shifts)} onAddShift={noop} onViewShift={noop} onNavigate={noop} now={NOW} {...extra} />);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");

const S = (o) => ({ hours: 8, rate: 12.5, paid: false, payday: null, travelCost: 0, employer: "Tesco", ...o });

describe("Home", () => {
  const html = render([
    S({ id: 1, date: "2026-10-05", start: "09:00", end: "17:00", travelCost: 5.6, paid: true }),
    S({ id: 2, date: "2026-10-06", start: "09:00", end: "15:00", hours: 6 }),
    S({ id: 3, date: "2026-10-08", start: "06:00", end: "14:00", travelCost: 5.6, employer: "Asda" }),
  ]);
  const t = text(html);

  it("greets by name with the UK date", () => {
    expect(t).toContain("Good morning, Baloo");
    expect(t).toContain("Wednesday 7 October");
  });

  it("next shift is the first, dominant block (hero card)", () => {
    const heroAt = html.indexOf("zc-card--hero");
    expect(heroAt).toBeGreaterThan(-1);
    expect(heroAt).toBeLessThan(html.indexOf("This week"));
    expect(t).toContain("Tomorrow");
    expect(t).toContain("06:00–14:00");
    expect(t).toContain("Asda");
    expect(t).toContain("£5.60 travel");
    expect(html).toContain('aria-label="£100.00"'); // expected pay
    expect(t).toContain("View shift");
  });

  it("Add shift is the obvious primary action", () => {
    expect(html).toMatch(/zc-btn--primary zc-btn--lg zc-btn--block zc-btn--raised[^>]*>.*Add shift/);
  });

  it("this week: earned, hours, real hourly rate (3 metrics max)", () => {
    expect(t).toContain("£175.00"); // 100 + 75
    expect(t).toContain("14h");
    expect(t).toContain("£12.10"); // (175 − 5.60) / 14 = 12.1
    expect(html.match(/zc-metric__value/g)).toHaveLength(3);
    expect(t).toContain("£100.00 more scheduled");
  });

  it("money to chase shows completed unpaid shifts", () => {
    expect(t).toContain("Still marked unpaid");
    expect(html).toContain('aria-label="£75.00"');
    expect(t).toContain("from 1 completed shift");
    expect(t).toContain("Review unpaid shifts");
  });

  it("Zero says: one actionable insight", () => {
    expect(t).toContain("Zero says");
    expect(t).toContain("You have £75.00 from 1 completed shift still marked unpaid.");
  });
});

describe("Home with nothing planned", () => {
  const t = text(render([S({ date: "2026-10-01", paid: true, start: "09:00", end: "17:00" })]));
  it("explains what to do next", () => {
    expect(t).toContain("No shifts planned");
    expect(t).toContain("Add your next shift");
    expect(t).toContain("All caught up");
    expect(t).toContain("Every completed shift is marked as paid.");
  });
  it("no hours this week shows a dash for real rate, not £NaN", () => {
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
    expect(t).toContain("—");
  });
});

// ZC 041: every state says what to do next.
const buttons = (html) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => text(m[1]).trim());

describe("Home with no shifts at all", () => {
  const html = render([]);
  const t = text(html);
  it("asks for the first shift, with one clear action", () => {
    expect(t).toContain("Add your first shift");
    expect(buttons(html)).toEqual(["Add a shift"]);
  });
  it("doesn't show empty figures or a misleading all caught up", () => {
    expect(t).not.toContain("This week");
    expect(t).not.toContain("All caught up");
    expect(t).not.toContain("Zero says");
    expect(t).not.toContain("No shifts planned");
  });
});

describe("Home with nothing coming up", () => {
  const html = render([S({ date: "2026-10-01", paid: true, start: "09:00", end: "17:00" })]);
  it("the next shift card holds the actions: add the next one, or see past shifts", () => {
    expect(buttons(html)).toContain("Add your next shift");
    expect(buttons(html)).toContain("See past shifts");
    expect(buttons(html)).not.toContain("Add shift"); // one primary action, not two
  });
  it("Zero doesn't repeat the same advice", () => {
    expect(text(html)).not.toContain("No shifts planned yet. Add your next shift");
  });
  it("past figures still show", () => {
    expect(text(html)).toContain("This week");
  });
});

describe("Home while loading", () => {
  const html = render([], { status: "loading" });
  // What a user sees: drop aria-hidden subtrees and invisible placeholder text.
  const visible = text(html.replace(/<span class="zc-skel-text"[^>]*>(?:[^<]|<(?!\/span>)[^>]*>)*?<\/span>/g, "").replace(/<section aria-hidden="true">[\s\S]*?<\/section>/g, ""));
  it("shows the layout in outline and says it's loading", () => {
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/role="status"[^>]*>Loading your shifts/);
    expect(html).toContain("zc-skel-text");
  });
  it("Add shift still works; no figures or empty state yet", () => {
    expect(buttons(html)).toEqual(["Add shift"]);
    expect(visible).not.toMatch(/£\s?\d|\d{2}:\d{2}|No shifts planned|Add your first shift/);
  });
  it("ZC 131: placeholders use the loaded card's own markup, so nothing jumps when shifts arrive", () => {
    const loaded = render([S({ id: 9, date: "2026-10-08", start: "06:00", end: "14:00" })]);
    for (const cls of ["zc-card zc-card--hero", "zc-eyebrow", "zc-h3", "zc-display zc-num", "zc-money--lg", "zc-metric__value"]) {
      expect(html, cls).toContain(cls);
      expect(loaded, cls).toContain(cls);
    }
    expect(text(html)).toContain("What you've earned"); // the week header is real
    expect(html).toMatch(/zc-card zc-card--hero[^"]*" aria-hidden="true"/);
  });
});

describe("Home when the first load failed", () => {
  it("explains and offers Try again, not the empty state", () => {
    const html = render([], { status: "error" });
    const t = text(html);
    expect(html).toMatch(/role="alert"/);
    expect(t).toContain("Couldn't load your shifts");
    expect(t).toContain("Your shifts are safe");
    expect(buttons(html)).toEqual(["Try again"]);
    expect(t).not.toContain("Add your first shift");
  });
  it("says when the problem is the connection", () => {
    expect(text(render([], { status: "error", offline: true }))).toContain("You're offline. Connect to the internet, then try again.");
  });
  it("shows progress while retrying", () => {
    expect(render([], { status: "error", retrying: true })).toMatch(/aria-busy="true"[^>]*>.*Trying again/);
  });
});

describe("Home when a refresh failed", () => {
  const shifts = [S({ id: 3, date: "2026-10-08", start: "06:00", end: "14:00" })];
  it("keeps the last figures and offers Try again", () => {
    const html = render(shifts, { refreshError: true });
    const t = text(html);
    expect(t).toContain("Couldn't refresh your shifts. Showing what was last loaded.");
    expect(buttons(html)[0]).toBe("Try again");
    expect(t).toContain("06:00–14:00");
  });
  it("offline, the app's offline banner says it instead", () => {
    expect(text(render(shifts, { refreshError: true, offline: true }))).not.toContain("Couldn't refresh");
  });
  it("no notice when the refresh worked", () => {
    expect(text(render(shifts))).not.toContain("Couldn't refresh");
  });
});
