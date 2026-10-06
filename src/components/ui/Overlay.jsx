import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "./cx";
import { IconButton } from "./Button";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Shared behaviour for Modal and Sheet: role="dialog", Escape and backdrop
// to close, focus moves in and is kept inside, focus returns to the
// trigger on close, page behind doesn't scroll.
function Dialog({ open, onClose, title, description, children, footer, dismissible = true, initialFocusRef, sheet = false, className }) {
  const panelRef = useRef(null);
  const titleId = `zc-dlg-${useId().replace(/:/g, "")}`;
  const descId = description ? `${titleId}-desc` : undefined;
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const panel = panelRef.current;
    // Focus the first real action (e.g. "Stay signed in"), not the close button.
    const focusables = panel ? [...panel.querySelectorAll(FOCUSABLE)] : [];
    const first = initialFocusRef?.current || focusables.find((el) => !el.hasAttribute("data-dialog-close")) || focusables[0] || panel;
    first?.focus({ preventScroll: true });

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    const onKey = (e) => {
      if (e.key === "Escape" && dismissible) {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) { e.preventDefault(); return; }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (previouslyFocused && typeof previouslyFocused.focus === "function") previouslyFocused.focus({ preventScroll: true });
    };
  }, [open, dismissible, initialFocusRef]);

  if (!open) return null;

  const content = (
    <div
      className={cx("zc-overlay", sheet && "zc-overlay--sheet")}
      onMouseDown={(e) => { if (dismissible && e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className={cx("zc-dialog", sheet && "zc-dialog--sheet", className)}
      >
        {sheet && <div className="zc-dialog__grabber" aria-hidden="true" />}
        <div className="zc-dialog__header">
          <div>
            <h2 className="zc-h2" id={titleId}>{title}</h2>
            {description && <p className="zc-dialog__desc" id={descId}>{description}</p>}
          </div>
          {dismissible && (
            <IconButton label="Close" variant="ghost" onClick={onClose} data-dialog-close="">
              <X size={20} aria-hidden="true" />
            </IconButton>
          )}
        </div>
        {children}
        {footer && <div className="zc-dialog__footer">{footer}</div>}
      </div>
    </div>
  );
  // Portal to <body> in the browser; inline when rendering without a DOM (tests).
  return typeof document === "undefined" ? content : createPortal(content, document.body);
}

/** Centred dialog for short confirmations and decisions. */
export function Modal(props) {
  return <Dialog {...props} sheet={false} />;
}

/** Bottom sheet on mobile (centred panel from 768px) for forms and details. */
export function Sheet(props) {
  return <Dialog {...props} sheet />;
}
