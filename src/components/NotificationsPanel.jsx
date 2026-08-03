import { COLORS, FONTS } from "../theme";

// Colour treatment per tone — background tint + accent bar.
const TONES = {
  danger: { bg: "rgba(194,84,63,0.08)", bar: COLORS.danger, ring: "rgba(194,84,63,0.18)" },
  gold: { bg: COLORS.goldTint, bar: COLORS.gold, ring: "rgba(224,160,43,0.20)" },
  green: { bg: COLORS.tint, bar: COLORS.brand, ring: "rgba(10,123,87,0.16)" },
  neutral: { bg: COLORS.card, bar: COLORS.border, ring: COLORS.border },
};

export default function NotificationsPanel({ nudges = [], onNavigate, onDismiss, onClose }) {
  return (
    <>
      {/* Tap-away backdrop */}
      <div
        onClick={onClose}
        style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(11,33,25,0.28)" }}
      />

      <div
        role="dialog"
        aria-label="Notifications"
        style={{
          position: "fixed",
          top: "calc(56px + env(safe-area-inset-top, 0px))",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 45,
          width: "calc(100% - 24px)",
          maxWidth: 420,
          background: COLORS.bg,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 20,
          boxShadow: "0 24px 60px -20px rgba(11,33,25,0.5)",
          overflow: "hidden",
          animation: "zc-notif-in 160ms ease-out",
        }}
      >
        <style>{`
          @keyframes zc-notif-in {
            from { opacity: 0; transform: translate(-50%, -8px); }
            to   { opacity: 1; transform: translate(-50%, 0); }
          }
        `}</style>

        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px",
            borderBottom: `1px solid ${COLORS.line}`,
          }}
        >
          <p
            style={{
              fontFamily: FONTS.display,
              fontWeight: 700,
              fontSize: 16,
              color: COLORS.ink,
              margin: 0,
            }}
          >
            Notifications
          </p>
          <button
            onClick={onClose}
            aria-label="Close notifications"
            style={{
              border: "none",
              background: "none",
              color: COLORS.inkSoft,
              fontSize: 20,
              lineHeight: 1,
              cursor: "pointer",
              padding: 4,
            }}
          >
            ×
          </button>
        </div>

        {/* List */}
        <div style={{ maxHeight: "60vh", overflowY: "auto", padding: nudges.length ? "10px" : 0 }}>
          {nudges.length === 0 ? (
            <div style={{ padding: "34px 24px", textAlign: "center" }}>
              <div style={{ fontSize: 30, marginBottom: 8 }}>✅</div>
              <p style={{ fontFamily: FONTS.display, fontWeight: 700, fontSize: 15, color: COLORS.ink, margin: "0 0 4px" }}>
                You're all caught up
              </p>
              <p style={{ fontFamily: FONTS.body, fontSize: 13, color: COLORS.inkSoft, margin: 0, lineHeight: 1.5 }}>
                We'll nudge you when money's owed, payday's near, or a shift needs a look.
              </p>
            </div>
          ) : (
            nudges.map((n) => {
              const t = TONES[n.tone] || TONES.neutral;
              return (
                <div
                  key={n.id}
                  style={{
                    display: "flex",
                    gap: 12,
                    padding: "12px 12px",
                    marginBottom: 8,
                    background: t.bg,
                    border: `1px solid ${t.ring}`,
                    borderLeft: `3px solid ${t.bar}`,
                    borderRadius: 14,
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      flex: "0 0 34px",
                      borderRadius: 10,
                      background: COLORS.card,
                      border: `1px solid ${t.ring}`,
                      display: "grid",
                      placeItems: "center",
                      fontSize: 16,
                    }}
                  >
                    {n.emoji}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button
                      onClick={() => onNavigate && onNavigate(n.tab)}
                      style={{
                        border: "none",
                        background: "none",
                        padding: 0,
                        textAlign: "left",
                        cursor: onNavigate ? "pointer" : "default",
                        width: "100%",
                      }}
                    >
                      <p
                        style={{
                          fontFamily: FONTS.body,
                          fontWeight: 700,
                          fontSize: 13.5,
                          color: COLORS.ink,
                          margin: 0,
                          lineHeight: 1.3,
                        }}
                      >
                        {n.title}
                      </p>
                      <p
                        style={{
                          fontFamily: FONTS.body,
                          fontSize: 12.5,
                          color: COLORS.inkSoft,
                          margin: "3px 0 0",
                          lineHeight: 1.45,
                        }}
                      >
                        {n.body}
                      </p>
                    </button>
                  </div>

                  <button
                    onClick={() => onDismiss && onDismiss(n.id)}
                    aria-label="Dismiss"
                    style={{
                      border: "none",
                      background: "none",
                      color: COLORS.label,
                      fontSize: 16,
                      lineHeight: 1,
                      cursor: "pointer",
                      padding: "0 2px",
                      alignSelf: "flex-start",
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
