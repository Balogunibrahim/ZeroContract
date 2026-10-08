// Zero landing (ZC 170): what Zero shows before a conversation starts.
// A money snapshot, quick actions, one insight from the user's records and
// popular questions. Every question goes through the normal Zero flow
// (onAsk), so usage limits, Zero+ and offline answers work as before.
// Figures come from lib/zeroLanding.js (existing finance engine only).
import { ChevronRight, CircleHelp, FileText, HandCoins, Landmark, Lightbulb, Plus, TrendingDown, Wallet, CalendarClock, Percent } from "lucide-react";
import { Button, MoneyDisplay, formatAmount } from "../ui";
import { ZAvatar } from "./ZAvatar";
import { ONBOARDING_TEXT, QUICK_ACTIONS, POPULAR_QUESTIONS } from "../../lib/zeroLanding";

const ACTION_ICONS = { "take-home": Wallet, tax: Landmark, payslip: FileText, owed: HandCoins };
const QUESTION_ICONS = { "take-home": Wallet, owed: HandCoins, lower: TrendingDown, payslip: FileText, tax: Landmark };
const INSIGHT_ICONS = { owed: HandCoins, upcoming: CalendarClock, keep: Percent };

function Snapshot({ snapshot, onAddShift }) {
  if (snapshot.kind === "empty") {
    return (
      <section className="zc-zero-snapshot zc-zero-snapshot--empty" aria-labelledby="zc-zero-snapshot-title">
        <p className="zc-eyebrow" id="zc-zero-snapshot-title">Your money picture</p>
        <p className="zc-zero-snapshot__empty-text">{ONBOARDING_TEXT}</p>
        {onAddShift && <Button onClick={onAddShift} iconLeft={<Plus size={18} aria-hidden="true" />}>Add a shift</Button>}
      </section>
    );
  }
  const takeHome = snapshot.kind === "take_home";
  return (
    <section className="zc-zero-snapshot" aria-labelledby="zc-zero-snapshot-title">
      <p className="zc-eyebrow" id="zc-zero-snapshot-title">{takeHome ? "Estimated take home" : "Earned this tax year"}</p>
      <MoneyDisplay amount={snapshot.amount} size="xl" estimated={takeHome} className="zc-zero-snapshot__amount" />
      <div className="zc-zero-snapshot__meta">
        <span>{takeHome ? `${snapshot.yearLabel} · from ${formatAmount(snapshot.gross)} gross` : `${snapshot.yearLabel} · before tax`}</span>
        {takeHome && snapshot.month != null && <span className="zc-zero-snapshot__month zc-num">+{formatAmount(snapshot.month)} this month</span>}
      </div>
      {!takeHome && snapshot.needsTaxRegion && <p className="zc-zero-snapshot__note">Add your tax region in Profile to see what you'll take home.</p>}
    </section>
  );
}

export default function ZeroLanding({ greeting, snapshot, insight, onAsk, onAddShift }) {
  const InsightIcon = (insight && INSIGHT_ICONS[insight.icon]) || Lightbulb;
  return (
    <div className="zc-zero-landing">
      <header className="zc-zero-hero">
        <p className="zc-eyebrow">Ask about your money</p>
        <div className="zc-zero-hero__title">
          <ZAvatar size={44} radius={14} />
          <div>
            <h1 className="zc-h1">Zero</h1>
            <p className="zc-zero-hero__role">Your financial assistant</p>
          </div>
        </div>
        <p className="zc-zero-hero__lede">{greeting} Understand your shifts, pay and tax.</p>
      </header>

      <Snapshot snapshot={snapshot} onAddShift={onAddShift} />

      {/* ZC 130: with no shifts yet, don't offer questions Zero can't answer. */}
      {snapshot.kind !== "empty" && (
        <nav className="zc-zero-actions" aria-label="Quick actions">
          {QUICK_ACTIONS.map((a) => {
            const Icon = ACTION_ICONS[a.id];
            return (
              <button key={a.id} type="button" className="zc-zero-action" onClick={() => onAsk(a.question)}>
                <span className="zc-zero-action__icon"><Icon size={20} aria-hidden="true" /></span>
                <span className="zc-zero-action__label">{a.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {insight && (
        <section className="zc-zero-insight" aria-labelledby="zc-zero-insight-title">
          <span className="zc-zero-insight__icon"><InsightIcon size={18} aria-hidden="true" /></span>
          <div className="zc-zero-insight__body">
            <p className="zc-eyebrow" id="zc-zero-insight-title">Zero insight</p>
            <p className="zc-zero-insight__text">{insight.text}</p>
            <button type="button" className="zc-zero-insight__ask" onClick={() => onAsk(insight.question)}>
              Ask Zero about this <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {snapshot.kind !== "empty" && (
        <section className="zc-zero-questions" aria-labelledby="zc-zero-questions-title">
          <h2 className="zc-eyebrow" id="zc-zero-questions-title">Popular questions</h2>
          <ul className="zc-zero-questions__list">
            {POPULAR_QUESTIONS.map((q) => {
              const Icon = QUESTION_ICONS[q.id] || CircleHelp;
              return (
                <li key={q.id}>
                  <button type="button" className="zc-zero-question" onClick={() => onAsk(q.question)}>
                    <Icon size={18} aria-hidden="true" className="zc-zero-question__icon" />
                    <span className="zc-zero-question__text">{q.question}</span>
                    <ChevronRight size={18} aria-hidden="true" className="zc-zero-question__arrow" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
