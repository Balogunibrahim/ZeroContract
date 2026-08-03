import { useState } from "react";
import { X, Check, Sparkles, Loader } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { COLORS, FONTS } from "../theme";

const BENEFITS = [
  "Unlimited questions to Zero, your money assistant",
  "Payslip checker — catch underpayment automatically",
  "Upload a payslip PDF and auto-fill the figures",
  "Priority on every new Zero+ feature",
];

// Upgrade sheet. Starts a Stripe Checkout session via the create-checkout edge
// function and redirects the browser to Stripe. `reason` is an optional line
// explaining what prompted the upsell.
export default function Paywall({ reason, onClose }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const subscribe = async () => {
    setError("");
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke("create-checkout", { body: {} });
      if (fnErr) throw fnErr;
      if (data?.url) { window.location.href = data.url; return; }
      setError(data?.message || "Couldn't start checkout. Please try again.");
    } catch (_e) {
      setError("Couldn't start checkout. Please try again.");
    }
    setLoading(false);
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(9,27,21,0.55)", display: "flex", alignItems: "flex-end", justifyContent: "center", backdropFilter: "blur(2px)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 460, background: COLORS.bg, borderRadius: "22px 22px 0 0", overflow: "hidden", boxShadow: "0 -18px 44px -18px rgba(0,0,0,0.5)", animation: "zc-sheet-up 0.28s ease" }}
      >
        {/* Deep-green header */}
        <div style={{ background: "linear-gradient(150deg,#0B4835,#0B3D2E 70%,#092b21)", padding: "22px 22px 20px", position: "relative", color: "#fff" }}>
          <button onClick={onClose} aria-label="Close" style={{ position: "absolute", top: 14, right: 14, width: 32, height: 32, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.14)", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer" }}>
            <X size={17} />
          </button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 10, fontWeight: 700, letterSpacing: 1, color: COLORS.deep, background: COLORS.gold, padding: "4px 9px", borderRadius: 8 }}>
            <Sparkles size={12} /> ZERO+
          </span>
          <h2 style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 23, letterSpacing: "-0.02em", margin: "12px 0 4px" }}>Unlock Zero+</h2>
          <p style={{ fontSize: 12.5, color: "#B7D8C9", margin: 0, lineHeight: 1.45 }}>
            {reason || "Get the tools that put money back in your pocket."}
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: "18px 22px calc(20px + env(safe-area-inset-bottom,0px))" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            {BENEFITS.map((b) => (
              <div key={b} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <span style={{ width: 20, height: 20, flexShrink: 0, borderRadius: "50%", background: COLORS.tint, color: COLORS.brand, display: "grid", placeItems: "center", marginTop: 1 }}>
                  <Check size={13} strokeWidth={3} />
                </span>
                <span style={{ fontFamily: FONTS.body, fontSize: 13.5, color: COLORS.ink, lineHeight: 1.4 }}>{b}</span>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "baseline", gap: 6, margin: "18px 0 4px" }}>
            <span style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 30, color: COLORS.ink }}>£2.99</span>
            <span style={{ fontSize: 13, color: COLORS.inkSoft }}>/ month</span>
          </div>
          <p style={{ fontSize: 11.5, color: COLORS.label, margin: "0 0 14px" }}>Cancel anytime. Secure checkout by Stripe.</p>

          {error && <p style={{ fontSize: 12.5, color: COLORS.danger, margin: "0 0 12px" }}>{error}</p>}

          <button
            onClick={subscribe}
            disabled={loading}
            style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 15, borderRadius: 15, border: "none", background: COLORS.brand, color: "#fff", fontFamily: FONTS.display, fontWeight: 700, fontSize: 15.5, cursor: "pointer", opacity: loading ? 0.7 : 1 }}
          >
            {loading ? <Loader size={18} className="zc-spin-i" /> : <Sparkles size={17} />}
            {loading ? "Starting checkout…" : "Go Zero+"}
          </button>
          <button onClick={onClose} style={{ width: "100%", marginTop: 8, padding: 12, borderRadius: 13, border: "none", background: "transparent", color: COLORS.inkSoft, fontFamily: FONTS.body, fontSize: 13.5, cursor: "pointer" }}>
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
