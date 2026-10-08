import { useId, useRef } from "react";
import { useModalBehaviour } from "./useModalBehaviour";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "./cx";
import { IconButton } from "./Button";

// Shared behaviour for Modal and Sheet: role="dialog", Escape and backdrop
// to close, focus moves in and is kept inside, focus returns to the
// trigger on close, page behind doesn't scroll.
function Dialog({ open, onClose, title, description, children, footer, dismissible = true, initialFocusRef, sheet = false, className }) {
  const panelRef = useRef(null);
  const titleId = `zc-dlg-${useId().replace(/:/g, "")}`;
  const descId = description ? `${titleId}-desc` : undefined;
  useModalBehaviour(panelRef, { open, onClose, dismissible, initialFocusRef });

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
        {/* Body is its own element so a form sheet (zc-dialog--form) can scroll
            it between a fixed header and footer, without sticky positioning. */}
        <div className="zc-dialog__body">{children}</div>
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
