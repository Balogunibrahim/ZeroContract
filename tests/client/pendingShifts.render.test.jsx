// ZC 121: pending (offline) shifts are visible in Work and Home, with a
// clear status, and conflicts ask the user.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PlannerTab from "../../src/tabs/PlannerTab.jsx";
import HomeTab from "../../src/tabs/HomeTab.jsx";
import ProfileTab from "../../src/tabs/ProfileTab.jsx";
import { OfflineBanner } from "../../src/app/StatusViews.jsx";
import { pendingAsShift } from "../../src/features/shifts/pendingAsShift.js";
import { enrichShifts } from "../../src/lib/finance/shifts.js";
import { rowToShift, shiftToRow } from "../../src/services/shiftService.js";

const noop = () => {};
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const FORM = { date: "2026-10-09", start: "09:00", end: "17:00", rate: "12.50", travelCost: "3", employer: "Tesco" };
const item = (o = {}) => ({ id: "p1", userId: "u1", form: FORM, createdAt: "2026-10-07T20:00:00Z", status: "pending", attempts: 0, lastError: null, ...o });
const pending = (items, o = {}) => ({ items, syncing: false, persistent: true, ready: true, sync: noop, keepBoth: noop, discard: noop, ...o });
const work = (p, extra = {}) => text(renderToStaticMarkup(
  <PlannerTab future={[]} past={[]} onEdit={noop} onDelete={noop} onTogglePaid={noop} employers={[]} profile={{ settings: { weekStart: "Mon" } }} onAddShift={noop} pending={p} {...extra} />,
));

describe("3. pending shifts in Work", () => {
  it("listed with date, times, employer and expected pay, marked not uploaded", () => {
    const t = work(pending([item()]), { offline: true });
    expect(t).toContain("1 shift saved on this device");
    expect(t).toContain("Fri 9 Oct");
    expect(t).toContain("09:00–17:00");
    expect(t).toContain("Tesco");
    expect(t).toContain("Not uploaded");
    expect(t).toContain("You're offline. These will upload automatically when you're back online.");
    expect(t).toContain("They aren't in your totals until they upload.");
  });
  it("Work doesn't say 'No shifts yet' when shifts are waiting", () => {
    expect(work(pending([item()]))).not.toContain("No shifts yet");
  });
  it("online: Try now; a failed attempt says we'll keep trying", () => {
    const t = work(pending([item({ attempts: 1, lastError: "Couldn't save your shift." })]));
    expect(t).toContain("Try now");
    expect(t).toContain("Couldn't upload yet. They're kept on this device and we'll keep trying.");
  });
  it("while uploading", () => {
    expect(work(pending([item()], { syncing: true }))).toContain("Uploading now");
  });
  it("a conflict explains the clash and offers keep both or discard", () => {
    const t = work(pending([item({ status: "conflict", conflictWith: { id: "s1", date: "2026-10-09", start: "08:00", end: "12:00", employer: "Asda" } })]));
    expect(t).toContain("Needs your decision");
    expect(t).toContain("This overlaps a shift you already saved on Fri 9 Oct (08:00–12:00, Asda)");
    expect(t).toContain("Nothing has been changed.");
    expect(t).toContain("Keep both");
    expect(t).toContain("Discard offline copy");
  });
  it("nothing shown when nothing is waiting", () => {
    expect(work(pending([]))).not.toContain("saved on this device");
  });
});

describe("Home and Settings", () => {
  const home = (p, extra = {}) => text(renderToStaticMarkup(<HomeTab firstName="B" shifts={[]} onAddShift={noop} onViewShift={noop} onNavigate={noop} pending={p} now={new Date("2026-10-07T08:00:00Z")} {...extra} />));
  it("Home summarises and links to Work", () => {
    const t = home(pending([item(), item({ id: "p2" })]), { offline: true });
    expect(t).toContain("2 shifts not uploaded yet.");
    expect(t).toContain("They'll upload when you're back online.");
    expect(t).toContain("View");
    expect(t).not.toContain("Add your first shift");
  });
  it("Home asks for a decision on conflicts", () => {
    expect(home(pending([item({ status: "conflict" })]))).toContain("1 needs your decision.");
  });
  it("offline after a failed first load, a shift can still be added", () => {
    const t = home(pending([]), { status: "error", offline: true });
    expect(t).toContain("Add a shift offline");
    expect(t).toContain("It's saved on this device and uploads when you're back online.");
  });
  it("Settings warns before sign out removes unsynced shifts", () => {
    const t = text(renderToStaticMarkup(<ProfileTab profile={{ first_name: "B", settings: {} }} session={{ user: { email: "a@b.c" } }} onLogout={noop} pendingCount={1} />));
    expect(t).toContain("1 shift hasn't uploaded yet. Signing out removes it from this device.");
  });
  it("the offline banner says what actually happens", () => {
    expect(text(renderToStaticMarkup(<OfflineBanner />))).toContain("New shifts are saved on this device and upload when you're back online.");
  });
});

describe("10. pending shifts use the existing model and finance engine", () => {
  it("figures match a saved shift with the same details", () => {
    const viaPending = pendingAsShift(item());
    const viaSaved = enrichShifts([rowToShift({ id: "p1", ...shiftToRow(FORM, "u1") })])[0];
    expect(viaPending).toEqual(viaSaved);
    expect(viaPending.earnings).toBe(100);
  });
});

describe("privacy policy", () => {
  it("says unsynced shifts may be kept in IndexedDB until they upload, and what never is", async () => {
    const { default: PrivacyPolicy } = await import("../../src/components/PrivacyPolicy.jsx");
    const t = text(renderToStaticMarkup(<PrivacyPolicy onClose={() => {}} />));
    expect(t).toContain("kept temporarily in your browser's IndexedDB storage on that device until they can be uploaded");
    expect(t).toContain("Once a shift uploads, the copy on your device is deleted.");
    expect(t).toContain("If you sign out first, any shifts that haven't uploaded are deleted from the device");
    expect(t).toContain("not your payslips or payslip check results, your conversations with Zero, payment details or your password");
  });
});
