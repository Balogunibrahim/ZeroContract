import { useCallback, useMemo, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cx } from "./cx";
import { ToastContext } from "./toastContext";

const ICONS = { default: Info, success: CheckCircle2, danger: AlertCircle };

/** One toast. Presentational: use it directly or through ToastProvider. */
export function Toast({ tone = "default", onClose, action = null, children }) {
  const Icon = ICONS[tone] || Info;
  return (
    <div className={cx("zc-toast", tone !== "default" && `zc-toast--${tone}`)}>
      <span className="zc-toast__icon" aria-hidden="true"><Icon size={18} /></span>
      <div className="zc-toast__body">
        {children}
        {action && (
          <div><button type="button" className="zc-toast__action" onClick={action.run}>{action.label}</button></div>
        )}
      </div>
      {onClose && (
        <button type="button" className="zc-toast__close" onClick={onClose} aria-label="Dismiss">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Fixed region above the bottom navigation. Announced politely to screen
 * readers. Render a single controlled toast with `message`, or use
 * ToastProvider for app-wide toasts.
 */
export function ToastRegion({ children }) {
  return (
    <div className="zc-toast-region" role="status" aria-live="polite">
      {children}
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);

  const show = useCallback((message, { tone = "default", duration = 4000 } = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]); // max 3 on screen
    if (duration > 0) timers.current.set(id, setTimeout(() => dismiss(id), duration));
    return id;
  }, [dismiss]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastRegion>
        {toasts.map((t) => (
          <Toast key={t.id} tone={t.tone} onClose={() => dismiss(t.id)}>{t.message}</Toast>
        ))}
      </ToastRegion>
    </ToastContext.Provider>
  );
}
