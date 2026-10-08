import { useState, useRef, useEffect } from "react";
import { ArrowUp } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { readFunctionError } from "../lib/functionErrors";
import { localAnswer } from "../lib/zeroLocal";
import { buildZeroContext } from "../lib/zeroContext";
import { todayISO } from "../lib/finance/dates";
import { londonClock, greetingFor } from "../lib/finance/home";
import { Button } from "../components/ui";
import { COLORS, FONTS } from "../theme";
import { ZAvatar } from "../components/zero/ZAvatar";
import ZeroLanding from "../components/zero/ZeroLanding";
import { zeroSnapshot, zeroInsight } from "../lib/zeroLanding";


// The free allowance (10 a month) is counted and enforced by the zero Edge
// Function. This screen only displays what the server reports.
const UPGRADE_TEXT = "You've used your 10 free questions this month. Go Zero+ for unlimited answers, plus the payslip checker and tax co-pilot.";

// Offline answers and starters live in lib/zeroLocal.js (ZC 090).


function Bars({ bars }) {
  return (
    <div style={{ marginTop: "var(--zc-space-3)", display: "flex", flexDirection: "column", gap: "var(--zc-space-2)" }}>
      {bars.map((b) => (
        <div key={b.label} style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-2)" }}>
          <div style={{ width: 78, fontSize: 12, color: COLORS.inkSoft, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.label}</div>
          <div style={{ flex: 1, height: 9, background: "var(--zc-subtle)", borderRadius: "var(--zc-radius-xs)", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${Math.round((b.value / b.max) * 100)}%`, background: COLORS.brand }} /></div>
          <div style={{ width: 54, textAlign: "right", fontFamily: FONTS.display, fontSize: 12.5, fontWeight: 700, color: COLORS.ink }}>{b.display}</div>
        </div>
      ))}
    </div>
  );
}

export default function ZeroTab({ firstName, shifts, taxEstimate, employerTax = null, totalEarned, totalUnpaid, nextPayday, profile, onUpgrade, onAddShift, lastPayslipCheck = null }) {
  // ZC 130: greet for the time of day (it always said "Evening"), and with no
  // shifts yet, say what Zero needs before suggesting questions it can't answer.
  const hasShifts = (shifts?.length || 0) > 0;
  const hello = `${greetingFor(londonClock(new Date()).minutes)}${firstName ? `, ${firstName}` : ""}.`;
  const greeting = hasShifts
    ? `${hello} Ask me anything about your shifts, pay, or tax.`
    : `${hello} I answer from the shifts you log, and there aren't any yet. Add your first shift, then ask me what you'll take home, what you're still owed and when you'll be paid.`;
  const [messages, setMessages] = useState([{ from: "zero", text: greeting }]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef(null);

  // Server reported state. null = not loaded yet.
  const [serverPlus, setServerPlus] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const isPlus = serverPlus ?? !!profile?.settings?.zeroPlus;

  useEffect(() => {
    let cancelled = false;
    supabase.functions
      .invoke("zero", { body: { action: "usage" } })
      .then(({ data }) => {
        if (cancelled || !data || typeof data.plus !== "boolean") return;
        setServerPlus(data.plus);
        setRemaining(data.plus ? null : data.remaining);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Follow the conversation once it has started; before that, keep the
  // greeting in view on short screens instead of jumping to the last chip.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && (messages.length > 1 || typing)) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  const ctx = { shifts, taxEstimate, totalEarned, totalUnpaid, nextPayday, today: todayISO() };

  // ZC 170: before the first question Zero shows its landing dashboard; the
  // conversation below takes over once something is asked.
  const landing = messages.length <= 1 && !typing;
  const today = ctx.today;
  const snapshot = landing ? zeroSnapshot({ shifts: shifts || [], taxEstimate, profile, today }) : null;
  const insight = landing ? zeroInsight({ shifts: shifts || [], taxEstimate, today }) : null;

  // Small, typed summary for the AI (ZC 091): lib/zeroContext.js.
  const buildContext = () => buildZeroContext({ shifts, profile, taxEstimate, employerTax, today: todayISO(), lastPayslipCheck });

  const ask = async (text) => {
    const q = (text || "").trim();
    if (!q || typing) return;
    const history = messages.filter((m) => m.text).map((m) => ({ role: m.from === "user" ? "user" : "assistant", content: m.text }));
    setMessages((m) => [...m, { from: "user", text: q }]);
    setInput("");

    // Shortcut when the server already told us the allowance is used up.
    // The server enforces the limit regardless of what this screen thinks.
    if (!isPlus && remaining === 0) {
      setMessages((m) => [...m, { from: "zero", upgrade: true, text: UPGRADE_TEXT }]);
      return;
    }
    setTyping(true);

    try {
      const { data, error } = await supabase.functions.invoke("zero", { body: { message: q, history, context: buildContext() } });
      if (error) {
        const { status, body } = await readFunctionError(error);
        if (status === 402) {
          setTyping(false);
          setServerPlus(false);
          setRemaining(0);
          setMessages((m) => [...m, { from: "zero", upgrade: true, text: body?.reply || UPGRADE_TEXT }]);
          return;
        }
        if (status === 401) {
          setTyping(false);
          setMessages((m) => [...m, { from: "zero", text: body?.reply || "Please sign in again." }]);
          return;
        }
        throw error;
      }
      setTyping(false);
      if (typeof data?.plus === "boolean") setServerPlus(data.plus);
      if (typeof data?.remaining === "number") setRemaining(data.remaining);
      if (data?.reply) {
        setMessages((m) => [
          ...m,
          ...(data.redacted ? [{ from: "note", text: "Bank, card or ID numbers were removed before your question was sent. You never need to share them with Zero." }] : []),
          { from: "zero", text: data.reply },
        ]);
        return;
      }
      throw new Error("empty");
    } catch {
      // Offline / not-configured fallback: answer from data locally.
      // ZC 132: say so, and offer to ask again when we're online.
      const a = localAnswer(q, ctx);
      const offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
      setTyping(false);
      setMessages((m) => [
        ...m,
        {
          from: "note",
          text: offlineNow
            ? "You're offline, so this answer comes from the shifts on this device."
            : "Couldn't reach Zero just now, so this answer comes from the shifts on this device.",
          retry: offlineNow ? null : q,
        },
        { from: "zero", ...a },
      ]);
    }
  };

  return (
    // Content height, capped at the space between the app header and the
    // bottom navigation (max-height, not height). Short content stays short;
    // longer content (the landing dashboard, a long conversation) fills the
    // cap and scrolls inside, keeping the composer in view above the
    // navigation. No min-height or auto margins pushing the composer down.
    <div className="zc-zero" style={{ maxWidth: "var(--zc-content-narrow)", margin: "0 auto", display: "flex", flexDirection: "column", maxHeight: "calc(100dvh - var(--zc-shell-chrome, 150px) - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))" }}>
      {landing ? (
        <div ref={scrollRef} className="zc-zero__scroll">
          <ZeroLanding greeting={hello} snapshot={snapshot} insight={insight} onAsk={ask} onAddShift={onAddShift} />
        </div>
      ) : (
        <>
          <div style={{ padding: "var(--zc-space-4) var(--zc-space-5) var(--zc-space-1)" }}>
            <p className="zc-eyebrow" style={{ margin: "0 0 2px" }}>Ask about your money</p>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-2)" }}>
              <ZAvatar size={34} radius={11} />
              <h1 className="zc-h1">Zero</h1>
            </div>
          </div>

          <div ref={scrollRef} className="zc-zero__messages" style={{ flex: "0 1 auto", minHeight: 120, overflowY: "auto", padding: "var(--zc-space-3) var(--zc-space-5) 0" }}>
            {messages.map((m, i) => (
              m.from === "note" ? (
                <div key={i} role="status" style={{ margin: "0 0 var(--zc-space-3)", fontSize: 12, color: COLORS.inkSoft, textAlign: "center" }}>
                  <p style={{ margin: 0 }}>{m.text}</p>
                  {m.retry && i === messages.length - 2 && !typing && (
                    <Button variant="tertiary" size="sm" onClick={() => ask(m.retry)}>Ask Zero again</Button>
                  )}
                </div>
              ) : m.from === "user" ? (
                <div key={i} style={{ display: "flex", justifyContent: "flex-end", marginBottom: "var(--zc-space-3)" }}>
                  <div style={{ maxWidth: "80%", background: "var(--zc-color-accent)", color: "var(--zc-color-on-accent)", borderRadius: "var(--zc-radius-control) var(--zc-radius-control) var(--zc-radius-xs) var(--zc-radius-control)", padding: "var(--zc-space-3) var(--zc-space-3)", fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{m.text}</div>
                </div>
              ) : (
                <div key={i} style={{ display: "flex", gap: "var(--zc-space-2)", alignItems: "flex-end", marginBottom: "var(--zc-space-3)" }}>
                  <ZAvatar />
                  <div style={{ maxWidth: "86%", background: m.upgrade ? COLORS.goldTint : COLORS.card, border: `1px solid ${m.upgrade ? "#EFDCAF" : COLORS.border}`, borderRadius: "var(--zc-radius-control) var(--zc-radius-control) var(--zc-radius-control) var(--zc-radius-xs)", padding: "var(--zc-space-3) var(--zc-space-3)", fontSize: 14, color: COLORS.ink, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                    {m.text}
                    {m.bars && <Bars bars={m.bars} />}
                    {m.caption && <div style={{ fontSize: 11, color: COLORS.label, marginTop: "var(--zc-space-1)" }}>{m.caption}</div>}
                    {m.upgrade && <div onClick={() => onUpgrade && onUpgrade()} style={{ marginTop: "var(--zc-space-3)", background: COLORS.gold, color: COLORS.deep, textAlign: "center", fontWeight: 700, fontSize: 13, padding: "var(--zc-space-3)", borderRadius: "var(--zc-radius-sm)", cursor: "pointer" }}>Go Zero+</div>}
                  </div>
                </div>
              )
            ))}

            {typing && (
              <div style={{ display: "flex", gap: "var(--zc-space-2)", alignItems: "center", marginBottom: "var(--zc-space-3)" }}>
                <ZAvatar />
                <div style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: "var(--zc-radius-control)", padding: "var(--zc-space-3) var(--zc-space-4)", display: "flex", gap: "var(--zc-space-1)" }}>
                  <Dot /><Dot delay={0.15} /><Dot delay={0.3} />
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <div className="zc-zero__composer" style={{ padding: "var(--zc-space-6) var(--zc-space-5) var(--zc-space-3)" }}>
        <form className="zc-ask" onSubmit={(e) => { e.preventDefault(); ask(input); }} style={{ display: "flex", alignItems: "center", gap: "var(--zc-space-2)", background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: "var(--zc-radius-card)", padding: "var(--zc-space-1) var(--zc-space-2) var(--zc-space-1) var(--zc-space-4)" }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Zero…" aria-label="Ask Zero" style={{ flex: 1, minWidth: 0, minHeight: 44, border: "none", outline: "none", background: "transparent", fontFamily: FONTS.body, fontSize: 14, color: COLORS.ink }} />
          <button type="submit" aria-label="Send" disabled={typing} style={{ width: 44, height: 44, borderRadius: "50%", border: "none", background: "var(--zc-color-accent)", color: "var(--zc-color-on-accent)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, opacity: typing ? 0.6 : 1 }}>
            <ArrowUp size={18} color="currentColor" />
          </button>
        </form>
        <div style={{ textAlign: "center", fontSize: 10.5, color: COLORS.label, marginTop: "var(--zc-space-2)" }}>
          {isPlus ? "Zero+ · unlimited · estimates, not advice" : (<>{remaining == null ? "Free questions this month" : `${remaining} free question${remaining === 1 ? "" : "s"} left this month`} · <span onClick={() => onUpgrade && onUpgrade()} style={{ color: COLORS.brand, cursor: "pointer", fontWeight: 600 }}>Go Zero+ for unlimited</span></>)}
        </div>
      </div>
    </div>
  );
}

function Dot({ delay = 0 }) {
  return <span style={{ width: 7, height: 7, borderRadius: "50%", background: COLORS.label, animation: `zeroblink 1s ${delay}s infinite ease-in-out` }} />;
}
