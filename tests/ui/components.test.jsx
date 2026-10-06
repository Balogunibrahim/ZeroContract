// ZC 030: design system components render accessible markup.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import {
  Button, IconButton, Input, MoneyInput, Select, Card, StatCard, Badge, StatusChip,
  SectionHeader, MoneyDisplay, Metric, formatAmount, Modal, Sheet, Toast, ToastRegion,
  EmptyState, Skeleton, Spinner, Page, Stack, Grid, BottomNavigation,
} from "../../src/components/ui/index.js";

describe("Button", () => {
  it("defaults to a primary type=button", () => {
    const out = html(<Button>Add shift</Button>);
    expect(out).toContain('type="button"');
    expect(out).toContain("zc-btn--primary");
  });
  it("variants, sizes and full width", () => {
    const out = html(<Button variant="secondary" size="lg" block raised>Go</Button>);
    expect(out).toMatch(/zc-btn--secondary.*zc-btn--lg.*zc-btn--block.*zc-btn--raised/);
  });
  it("loading disables it and says so", () => {
    const out = html(<Button loading>Save</Button>);
    expect(out).toContain("disabled");
    expect(out).toContain('aria-busy="true"');
  });
  it("IconButton has an accessible name", () => {
    expect(html(<IconButton label="Close">x</IconButton>)).toContain('aria-label="Close"');
  });
});

describe("Fields", () => {
  it("label is tied to the input", () => {
    const out = html(<Input label="Employer" id="emp" />);
    expect(out).toContain('for="emp"');
    expect(out).toContain('id="emp"');
  });
  it("errors are announced and linked", () => {
    const out = html(<Input label="Rate" id="rate" error="Enter a rate" hint="Per hour" />);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-describedby="rate-error rate-hint"');
    expect(out).toContain("Enter a rate");
  });
  it("optional fields say so", () => {
    expect(html(<Input label="Notes" optional />)).toContain("(optional)");
  });
  it("money input: £ prefix, decimal keypad, tabular figures", () => {
    const out = html(<MoneyInput label="Rate" />);
    expect(out).toContain('inputMode="decimal"');
    expect(out).toContain("£");
    expect(out).toContain("zc-num");
  });
  it("select keeps its options", () => {
    expect(html(<Select label="Pay" defaultValue="w"><option value="w">Weekly</option></Select>)).toContain("Weekly");
  });
});

describe("money", () => {
  it("formats with 2dp and a true minus", () => {
    expect(formatAmount(1234.5, "GBP")).toBe("£1,234.50");
    expect(formatAmount(-12.4, "GBP")).toBe("−£12.40");
    expect(formatAmount(5, "GBP", { signed: true })).toBe("+£5.00");
    expect(formatAmount(undefined, "GBP")).toBe("£0.00");
  });
  it("MoneyDisplay speaks the full amount and splits pence at large sizes", () => {
    const out = html(<MoneyDisplay amount={184.2} currency="GBP" size="xl" />);
    expect(out).toContain('aria-label="£184.20"');
    expect(out).toContain("zc-money__pence");
    expect(out).toContain("zc-num");
  });
  it("estimated figures are visibly labelled (spec)", () => {
    const out = html(<MoneyDisplay amount={1446.33} currency="GBP" estimated />);
    expect(out).toContain("Estimate");
    expect(out).toContain('aria-label="£1,446.33, estimate"');
  });
  it("negative amounts carry a minus, not just colour", () => {
    const out = html(<MoneyDisplay amount={-50} currency="GBP" tone="auto" size="md" />);
    expect(out).toContain("−");
    expect(out).toContain("zc-money--negative");
  });
  it("Metric", () => {
    expect(html(<Metric label="Hours" value="24.5h" />)).toContain("Hours");
  });
});

describe("status never relies on colour alone", () => {
  const statuses = ["upcoming", "today", "completed", "paid", "unpaid", "due", "overdue", "estimated", "matched", "partial", "difference", "unverifiable", "plus"];
  it.each(statuses)("%s has an icon and words", (status) => {
    const out = html(<StatusChip status={status} />);
    expect(out).toContain("<svg");
    expect(out.replace(/<[^>]+>/g, "").trim().length).toBeGreaterThan(2);
  });
  it("Badge tones", () => {
    expect(html(<Badge tone="gold">ZERO+</Badge>)).toContain("zc-badge--gold");
  });
});

describe("cards and headers", () => {
  it("interactive cards are real buttons", () => {
    expect(html(<Card onClick={() => {}}>x</Card>)).toMatch(/^<button type="button"/);
  });
  it("hero variant", () => {
    expect(html(<Card variant="hero">x</Card>)).toContain("zc-card--hero");
  });
  it("StatCard label + value", () => {
    const out = html(<StatCard label="This week" value={<MoneyDisplay amount={312.4} currency="GBP" />} caption="24.5 hours" />);
    expect(out).toContain("This week");
    expect(out).toContain("24.5 hours");
  });
  it("SectionHeader uses the requested heading level", () => {
    expect(html(<SectionHeader title="Money to chase" as="h3" />)).toContain("<h3");
  });
});

describe("overlays", () => {
  it("closed modal renders nothing", () => {
    expect(html(<Modal open={false} title="x" />)).toBe("");
  });
  it("open modal is an accessible dialog", () => {
    const out = html(<Modal open title="Still there?" description="We'll sign you out" onClose={() => {}} />);
    expect(out).toContain('role="dialog"');
    expect(out).toContain('aria-modal="true"');
    const id = out.match(/aria-labelledby="([^"]+)"/)[1];
    expect(out).toContain(`id="${id}"`);
    expect(out).toContain('aria-label="Close"');
  });
  it("non-dismissible dialogs have no close button", () => {
    expect(html(<Modal open dismissible={false} title="x" />)).not.toContain('aria-label="Close"');
  });
  it("sheet variant", () => {
    expect(html(<Sheet open title="Add shift" onClose={() => {}} />)).toContain("zc-dialog--sheet");
  });
});

describe("feedback and loading", () => {
  it("toasts are announced politely", () => {
    const out = html(<ToastRegion><Toast tone="success">Saved</Toast></ToastRegion>);
    expect(out).toContain('aria-live="polite"');
    expect(out).toContain("Saved");
  });
  it("empty state gives a next step", () => {
    const out = html(<EmptyState title="No shifts yet" description="Add your first shift" action={<Button>Add shift</Button>} />);
    expect(out).toContain("No shifts yet");
    expect(out).toContain("Add shift");
  });
  it("skeletons are hidden from screen readers; spinner has a label", () => {
    expect(html(<Skeleton variant="text" lines={3} />)).toContain('aria-hidden="true"');
    expect(html(<Spinner label="Loading shifts" />)).toContain("Loading shifts");
  });
});

describe("layout and navigation", () => {
  it("Page reserves room for the nav by default", () => {
    expect(html(<Page>x</Page>)).toMatch(/^<div class="zc-page"/); // the app shell owns <main> (ZC 033)
    expect(html(<Page as="main">x</Page>)).toMatch(/^<main class="zc-page"/);
    expect(html(<Page nav={false} size="wide">x</Page>)).toContain("zc-page--wide zc-page--no-nav");
  });
  it("Stack and Grid use spacing tokens", () => {
    expect(html(<Stack gap={6}>x</Stack>)).toContain("gap:var(--zc-space-6)");
    const g = html(<Grid cols={1} md={2} lg={3}>x</Grid>);
    expect(g).toContain("--zc-grid-cols-md:2");
    expect(g).toContain("data-cols-lg");
  });
  it("BottomNavigation marks the current tab", () => {
    const items = [
      { id: "home", label: "Home", icon: <svg /> },
      { id: "zero", label: "Zero", icon: <svg />, prominent: true },
    ];
    const out = html(<BottomNavigation items={items} active="zero" onChange={() => {}} />);
    expect(out).toContain('aria-label="Main"');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toContain("zc-nav__item--prominent");
  });
});
