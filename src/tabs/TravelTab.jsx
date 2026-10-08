import { Car, Bus, Footprints, Plus } from "lucide-react";
import { travelStats, travelByWeek } from "../lib/finance/travel";
import {
  COLORS,
  FONTS,
  cardStyle,
  formatMoney,
  formatDate,
  currencySymbol,
} from "../theme";
import { ScreenLabel, DisplayHeader } from "../components/brand";
import { Page, Card, EmptyState, Button } from "../components/ui";

const GOLD_TEXT = "var(--zc-color-gold-text)"; // ZC 133: #B77E17 was 3.5:1 on white

const MODES = {
  driving: { label: "Driving", tag: "Drive", Icon: Car, bg: COLORS.tint, color: COLORS.brand, bar: COLORS.brand },
  transit: { label: "Bus / train", tag: "Bus", Icon: Bus, bg: COLORS.goldTint, color: GOLD_TEXT, bar: COLORS.gold },
  walking: { label: "Walking", tag: "Walk", Icon: Footprints, bg: "var(--zc-subtle)", color: COLORS.label, bar: COLORS.label },
};

function pad(n) { return String(n).padStart(2, "0"); }
function mondayOf(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return x;
}
function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

export default function TravelTab({ shiftsWithTravel, totalTravelCost, totalEarnings, totalHours, onAddShift }) {
  // All travel maths lives in lib/finance/travel.js (ZC 071).
  const { count, perShift, perHour, sharePct, modeTotals } = travelStats(shiftsWithTravel, totalTravelCost, totalEarnings, totalHours);
  const maxMode = Math.max(modeTotals.driving, modeTotals.transit, modeTotals.walking, 0.01);

  // Last 6 weeks trend
  const thisMon = mondayOf(new Date());
  const buckets = [];
  for (let i = 5; i >= 0; i--) {
    const start = new Date(thisMon);
    start.setDate(start.getDate() - i * 7);
    buckets.push({ key: iso(start), total: 0, label: `W${6 - i}` });
  }
  travelByWeek(shiftsWithTravel, buckets.map((b) => b.key), (d) => iso(mondayOf(new Date(d + "T00:00:00")))).forEach((t, i) => (buckets[i].total = t));
  const maxWeek = Math.max(...buckets.map((b) => b.total), 0.01);
  const peakIdx = buckets.reduce((best, b, i) => (b.total > buckets[best].total ? i : best), 0);

  // ZC 130: first time, no travel logged. Explain and offer the next step
  // instead of a hero of zeros.
  if (count === 0) {
    return (
      <Page size="narrow">
        <ScreenLabel>Getting there costs</ScreenLabel>
        <DisplayHeader>Travel</DisplayHeader>
        <Card as="section" aria-label="No travel costs yet">
          <EmptyState
            icon={<Car size={26} />}
            title="No travel costs yet"
            description="When you log a shift, add what getting there and back costs, or add the workplace address and tap Estimate travel. You'll see what travel takes out of your pay here."
            action={onAddShift && <Button onClick={onAddShift} iconLeft={<Plus size={18} aria-hidden="true" />}>Add a shift</Button>}
          />
        </Card>
      </Page>
    );
  }

  return (
    <Page size="narrow">
      <ScreenLabel>Getting there costs</ScreenLabel>
      <DisplayHeader>Travel</DisplayHeader>

      {/* Hero total */}
      <div style={{ background: "linear-gradient(150deg,#0B4835,#0B3D2E 72%,#092b21)", borderRadius: "var(--zc-radius-sheet)", padding: "var(--zc-space-6)", color: "#fff", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", right: -30, top: -40, width: 160, height: 160, background: "radial-gradient(circle,rgba(224,160,43,.24),transparent 70%)", borderRadius: "50%" }} />
        <p style={{ fontSize: 11, color: "#9FD0BE", textTransform: "uppercase", letterSpacing: 0.6, fontWeight: 600, margin: 0, position: "relative" }}>Total spent on travel</p>
        <p style={{ fontFamily: FONTS.display, fontSize: 44, fontWeight: 700, letterSpacing: "-0.03em", margin: "var(--zc-space-1) 0 0", lineHeight: 1, position: "relative" }}>
          <span style={{ color: "#7FC9AC", fontSize: 25 }}>{currencySymbol()}</span>{totalTravelCost.toFixed(2)}
        </p>
        <div style={{ display: "flex", gap: "var(--zc-space-5)", marginTop: "var(--zc-space-4)", position: "relative", zIndex: 2, flexWrap: "wrap" }}>
          <HeroStat value={String(count)} label={count === 1 ? "shift" : "shifts"} />
          <HeroStat value={formatMoney(perShift)} label="per shift" />
          <HeroStat value={`−${currencySymbol()}${perHour.toFixed(2)}/h`} label="on real rate" gold />
        </div>
      </div>

      {/* Share of earnings */}
      {sharePct != null && totalTravelCost > 0 && (
        <div style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-4) var(--zc-space-5)", marginTop: "var(--zc-space-3)", display: "flex", alignItems: "center", gap: "var(--zc-space-4)" }}>
          <span style={{ width: 60, height: 60, flex: "0 0 60px", borderRadius: "50%", background: `conic-gradient(${COLORS.gold} 0 ${Math.max(sharePct, 3)}%, ${COLORS.goldTint} ${Math.max(sharePct, 3)}% 100%)`, display: "grid", placeItems: "center" }}>
            <span style={{ width: 46, height: 46, borderRadius: "50%", background: COLORS.card, display: "grid", placeItems: "center", fontFamily: FONTS.display, fontSize: 13, fontWeight: 700, color: GOLD_TEXT }}>{sharePct}%</span>
          </span>
          <div>
            <p style={{ fontSize: 12.5, color: COLORS.inkSoft, margin: 0 }}>Share of what you earned</p>
            <p style={{ fontFamily: FONTS.display, fontSize: 16, fontWeight: 700, margin: "2px 0 0", lineHeight: 1.35, color: COLORS.ink }}>
              Travel took <span style={{ color: COLORS.brand }}>{sharePct}%</span> of your {formatMoney(totalEarnings)}
            </p>
          </div>
        </div>
      )}

      <>
          {/* Trend */}
          <SectionLabel>Last 6 weeks</SectionLabel>
          <div style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-5) var(--zc-space-5) var(--zc-space-4)" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: "var(--zc-space-2)", height: 96, marginTop: "var(--zc-space-1)" }}>
              {buckets.map((b, i) => {
                const h = b.total > 0 ? Math.max(12, (b.total / maxWeek) * 100) : 6;
                const isPeak = i === peakIdx && b.total > 0;
                const bg = b.total === 0 ? "#E6EAE7" : isPeak ? "linear-gradient(180deg,#F2C46A,#E0A02B)" : "linear-gradient(180deg,#3FD39C,#0A7B57)";
                return (
                  <div key={b.key} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--zc-space-2)", height: "100%", justifyContent: "flex-end" }}>
                    <div title={formatMoney(b.total)} style={{ width: "100%", height: `${h}%`, borderRadius: "var(--zc-radius-xs) var(--zc-radius-xs) 3px 3px", background: bg }} />
                    <small style={{ fontSize: 10, color: COLORS.label }}>{b.label}</small>
                  </div>
                );
              })}
            </div>
          </div>

          {/* By mode */}
          <SectionLabel>How you got there</SectionLabel>
          <div style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-2) var(--zc-space-5)" }}>
            {["driving", "transit", "walking"].map((m, idx) => {
              const cfg = MODES[m];
              const Icon = cfg.Icon;
              const val = modeTotals[m];
              return (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-3)", padding: "var(--zc-space-3) 0", borderTop: idx === 0 ? "none" : `1px solid ${COLORS.line}` }}>
                  <span style={{ width: 40, height: 40, flex: "0 0 40px", borderRadius: "var(--zc-radius-md)", background: cfg.bg, color: cfg.color, display: "grid", placeItems: "center" }}>
                    <Icon size={20} strokeWidth={1.9} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.ink }}>{cfg.label}</div>
                    <div style={{ height: 6, borderRadius: "var(--zc-radius-xs)", background: "var(--zc-subtle)", marginTop: "var(--zc-space-1)", overflow: "hidden" }}>
                      <div style={{ height: "100%", borderRadius: "var(--zc-radius-xs)", background: cfg.bar, width: `${Math.round((val / maxMode) * 100)}%` }} />
                    </div>
                  </div>
                  <span style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 15, color: val > 0 ? COLORS.ink : COLORS.label, whiteSpace: "nowrap" }}>{formatMoney(val)}</span>
                </div>
              );
            })}
          </div>

          {/* By shift */}
          <SectionLabel>By shift</SectionLabel>
          {shiftsWithTravel.map((s) => {
            const day = new Date(s.date + "T00:00:00").getDate();
            const cfg = MODES[s.travelMode] || null;
            const TagIcon = cfg ? cfg.Icon : null;
            const title = s.employer || s.workAddress || "Shift";
            return (
              <div key={s.id} style={{ ...cardStyle, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-3) var(--zc-space-4)", marginBottom: "var(--zc-space-2)", display: "flex", alignItems: "center", gap: "var(--zc-space-3)" }}>
                <span style={{ width: 44, height: 44, flex: "0 0 44px", borderRadius: "var(--zc-radius-md)", background: COLORS.tint, color: COLORS.brand, display: "grid", placeItems: "center", fontFamily: FONTS.display, fontWeight: 700, fontSize: 17 }}>{day}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: COLORS.ink, display: "flex", alignItems: "center", gap: "var(--zc-space-2)", minWidth: 0 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
                    {cfg && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--zc-space-1)", fontSize: 11, fontWeight: 600, color: "var(--zc-color-text)", background: "var(--zc-subtle)", padding: "2px var(--zc-space-2)", borderRadius: "var(--zc-radius-xs)", flexShrink: 0 }}>
                        {TagIcon && <TagIcon size={11} strokeWidth={2} />}{cfg.tag}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: COLORS.inkSoft, marginTop: 3 }}>
                    {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}
                    {s.distanceKm ? ` · ${s.distanceKm} km each way` : ""}
                  </div>
                </div>
                <span style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 16, color: COLORS.ink, whiteSpace: "nowrap" }}>{formatMoney(s.travelCost)}</span>
              </div>
            );
          })}
      </>

      <div style={{ background: COLORS.tint, borderRadius: "var(--zc-radius-control)", padding: "var(--zc-space-4) var(--zc-space-4)", marginTop: "var(--zc-space-4)" }}>
        <p style={{ fontSize: 12.5, color: "var(--zc-color-text)", lineHeight: 1.5, margin: 0 }}>
          Tip: add a workplace address when logging a shift and tap <b style={{ color: COLORS.brand }}>Estimate travel</b> to fill the cost automatically.
        </p>
      </div>
    </Page>
  );
}

function HeroStat({ value, label, gold }) {
  return (
    <div style={{ fontSize: 11, color: "#BFE0D3" }}>
      <b style={{ display: "block", fontFamily: FONTS.display, fontSize: 15, color: gold ? "#F0C766" : "#fff", fontWeight: 600 }}>{value}</b>
      {label}
    </div>
  );
}

function SectionLabel({ children }) {
  return (
    <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", color: COLORS.label, margin: "var(--zc-space-6) var(--zc-space-1) var(--zc-space-3)" }}>{children}</p>
  );
}
